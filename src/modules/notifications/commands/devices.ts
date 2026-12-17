import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { NotificationError, refusalsAsNotificationErrors } from "../errors";
import { MAX_ATTEMPTS } from "../rules/retry";
import { deviceLabel } from "../rules/device-label";
import { authKeySchema, endpointSchema, idSchema, p256dhSchema } from "../schemas";
import { enqueue } from "./enqueue";

/** A browser's push subscription, as `PushSubscription.toJSON()` gives it. */
export const registerDeviceSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({ p256dh: p256dhSchema, auth: authKeySchema }),
  /** The browser's user agent, for the device's label ("iPhone"). */
  userAgent: z.string().max(1000).default(""),
});

/** Where the test notification opens: the person's notification settings. */
const TEST_LINK = "/profile/notifications";

/**
 * Saves the caller's device (spec 008, AC-1.3; contracts/notifications-module.md)
 * and sends it the test notification, "Notifications are on". Answers the
 * device's id, which the app keeps in the `homi_device` cookie.
 *
 * - The same device again: its keys and label are updated.
 * - A device the caller turned off earlier: it's turned back on (restored).
 * - A device another person of this browser saved: it now follows the
 *   caller, who must hold the same subscription (migration 0023).
 */
export async function registerDevice(tx: Transaction, input: unknown): Promise<string> {
  const { endpoint, keys, userAgent } = registerDeviceSchema.parse(input);
  const current = await requireMember(tx);
  const me = current.member.id;
  const label = deviceLabel(userAgent);
  const values = { p256dh: keys.p256dh, auth: keys.auth, label };

  const id = await refusalsAsNotificationErrors(async () => {
    const live = await tx
      .selectFrom("notifications.push_subscriptions")
      .select("id")
      .where("member_id", "=", me)
      .where("endpoint", "=", endpoint)
      .where("deleted_at", "is", null)
      .executeTakeFirst();
    if (live) {
      await tx
        .updateTable("notifications.push_subscriptions")
        .set(values)
        .where("id", "=", live.id)
        .execute();
      return live.id;
    }

    // Another person who used this browser: the device follows the caller now.
    await sql`select notifications.take_over_device(
      ${endpoint}, ${keys.p256dh}, ${keys.auth})`.execute(tx);

    const earlier = await tx
      .selectFrom("notifications.push_subscriptions")
      .select("id")
      .where("member_id", "=", me)
      .where("endpoint", "=", endpoint)
      .orderBy("deleted_at", "desc")
      .executeTakeFirst();
    if (earlier) {
      await tx
        .updateTable("notifications.push_subscriptions")
        .set({ ...values, deleted_at: null, failed_at: null })
        .where("id", "=", earlier.id)
        .execute();
      return earlier.id;
    }

    const added = await tx
      .insertInto("notifications.push_subscriptions")
      .values({ house_id: current.house.id, member_id: me, endpoint, ...values })
      .returning("id")
      .executeTakeFirstOrThrow();
    return added.id;
  }).catch((error: unknown) => {
    // Still on for someone else with other keys: not this browser's subscription.
    if (isUniqueViolation(error)) throw new NotificationError("changed");
    throw error;
  });

  await addTest(tx, current.house.id, me, id);
  return id;
}

/**
 * Turns off one of the caller's devices (AC-1.6, AC-6.3): it gets nothing
 * more until it's turned on again. Refused ("not-found") for a device that
 * isn't the caller's or is already off.
 */
export async function removeDevice(tx: Transaction, deviceId: unknown): Promise<void> {
  const id = idSchema.parse(deviceId);
  const current = await requireMember(tx);
  const result = await tx
    .updateTable("notifications.push_subscriptions")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", id)
    .where("member_id", "=", current.member.id)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if ((result.numUpdatedRows ?? 0n) === 0n) throw new NotificationError("not-found");
}

/**
 * Sends a test notification to one of the caller's devices that's on
 * (AC-1.6). Refused ("not-found") for any other device.
 */
export async function sendTest(tx: Transaction, deviceId: unknown): Promise<void> {
  const id = idSchema.parse(deviceId);
  const current = await requireMember(tx);
  const device = await tx
    .selectFrom("notifications.push_subscriptions")
    .select("id")
    .where("id", "=", id)
    .where("member_id", "=", current.member.id)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!device) throw new NotificationError("not-found");
  await addTest(tx, current.house.id, current.member.id, id);
}

/**
 * "Notifications are on", for one device only. It's in the person's list like
 * every notification. It goes now, even during quiet hours: it checks the
 * device, and the person asked for it. The person's other devices are marked
 * as finished for it, so only this one shows it.
 */
async function addTest(tx: Transaction, houseId: string, me: string, deviceId: string) {
  await enqueue(tx, {
    houseId,
    recipients: [me],
    actorMemberId: null,
    type: "test",
    params: {},
    link: TEST_LINK,
  });
  const tests = await tx
    .updateTable("notifications.queue")
    .set({ deliver_after: sql`now()` })
    .where("member_id", "=", me)
    .where("type", "=", "test")
    .where("sent_at", "is", null)
    .where("withdrawn_at", "is", null)
    .returning("id")
    .execute();
  const others = await tx
    .selectFrom("notifications.push_subscriptions")
    .select("id")
    .where("member_id", "=", me)
    .where("id", "<>", deviceId)
    .where("deleted_at", "is", null)
    .execute();
  for (const test of tests) {
    for (const other of others) {
      await tx
        .insertInto("notifications.deliveries")
        .values({
          house_id: houseId,
          member_id: me,
          queue_id: test.id,
          subscription_id: other.id,
          attempts: MAX_ATTEMPTS,
          last_error: "another device's test",
        })
        .onConflict((conflict) => conflict.columns(["queue_id", "subscription_id"]).doNothing())
        .execute();
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

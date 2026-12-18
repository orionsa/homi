import { sql } from "kysely";

import type { Database } from "@/lib/db/client";
import { withSystemTransaction, type Transaction } from "@/lib/db/transaction";
import type { Push, PushOutcome, PushPayload } from "@/lib/push/outcome";
import { log } from "@/lib/log";
import { getMemberNames, getNotificationProfiles } from "@/modules/identity";

import { actionButtons, writeNotification } from "../messages";
import { MAX_ATTEMPTS, nextAttemptAt } from "../rules/retry";
import {
  claimDue,
  deliveriesOf,
  liveDevices,
  type ClaimedRow,
  type DeliveryRow,
  type DeviceRow,
} from "./claim";
import { bundle, rowsToBundle } from "./summary";

/** At most this many pushes wait on the network at once. */
const AT_ONCE = 20;

/**
 * No new batch starts after this long, so a run records everything well
 * inside its two-minute claim (a push gives up after 10 seconds). What's
 * left is released for the next run.
 */
const TIME_BUDGET_MS = 45_000;

export type SendDueOptions = {
  /** Only this person's rows: right after their action (research R4). All when left out. */
  memberId?: string;
  /** Only this house's rows: right after a change that notified some of its members. */
  houseId?: string;
  /** How to push: `web-push` in the app, a fake in tests. */
  push: Push;
};

export type SendDueResult = {
  /** Rows taken in this run. */
  claimed: number;
  /** Pushes tried (accepted or not). */
  attempted: number;
  /** Pushes the push services accepted. */
  pushed: number;
};

type Attempt = { row: ClaimedRow; device: DeviceRow; payload: PushPayload };

/**
 * Sends the phone notifications that are due (spec 008, research R4;
 * contracts/notifications-module.md), in three steps with their own short
 * transactions, so none stays open while waiting on Apple or Google:
 *
 * 1. Claim the due rows and commit, so no other run takes them.
 * 2. Push each row to each of its person's devices that hasn't had it yet;
 *    more than 3 new rows for one person go out as one summary (AC-5.5).
 * 3. Record each device's result (`deliveries`), drop devices the push
 *    service says are gone (AC-1.7), plan retries (FR-016), and mark a row
 *    sent once every device has a result.
 *
 * A row is saved before anything is sent, so a change that rolled back
 * sends nothing, and a device that already got a row never gets it again:
 * each batch's results are recorded as soon as it's done, and the run stops
 * starting batches well before its claim runs out.
 */
export async function sendDue(db: Database, options: SendDueOptions): Promise<SendDueResult> {
  const attempts = await withSystemTransaction(
    (tx) =>
      claimAndPrepare(tx, {
        memberId: options.memberId ?? null,
        houseId: options.houseId ?? null,
      }),
    db,
  );
  if (!attempts) return { claimed: 0, attempted: 0, pushed: 0 };

  const started = Date.now();
  let attempted = 0;
  let pushed = 0;
  for (let start = 0; start < attempts.work.length; start += AT_ONCE) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    const batch = attempts.work.slice(start, start + AT_ONCE);
    const outcomes = await Promise.all(batch.map((each) => pushSafely(options.push, each)));
    const now = new Date();
    await withSystemTransaction(async (tx) => {
      for (const [index, attempt] of batch.entries()) {
        await record(tx, attempt, outcomes[index]!, now);
      }
    }, db);
    attempted += batch.length;
    pushed += outcomes.filter((outcome) => outcome.kind === "sent").length;
  }

  await withSystemTransaction((tx) => markFinished(tx, attempts.rows), db);
  return { claimed: attempts.claimed, attempted, pushed };
}

/** A push that throws counts as no answer: tried again later. */
async function pushSafely(push: Push, attempt: Attempt): Promise<PushOutcome> {
  try {
    return await push(
      {
        endpoint: attempt.device.endpoint,
        p256dh: attempt.device.p256dh,
        auth: attempt.device.auth,
      },
      attempt.payload,
    );
  } catch {
    return { kind: "retry", error: "no answer" };
  }
}

/** Step 1: claim, bundle, and work out each push with its text. Commits before sending. */
async function claimAndPrepare(
  tx: Transaction,
  only: { memberId: string | null; houseId: string | null },
): Promise<{ claimed: number; rows: ClaimedRow[]; work: Attempt[] } | null> {
  const claimed = await claimDue(tx, only);
  if (claimed.length === 0) return null;

  const memberIds = [...new Set(claimed.map((row) => row.member_id))];
  const devices = await liveDevices(tx, memberIds);
  const delivered = await deliveriesOf(
    tx,
    claimed.map((row) => row.id),
  );
  const tried = new Set(delivered.map((each) => each.queue_id));

  // More than 3 new rows for one person: one summary instead (AC-5.5).
  // Without a device there's nothing to bundle; the rows are simply finished.
  let rows: ClaimedRow[] = [];
  for (const member of memberIds) {
    const mine = claimed.filter((row) => row.member_id === member);
    const toBundle = devices.some((device) => device.member_id === member)
      ? rowsToBundle(mine, tried)
      : [];
    if (toBundle.length === 0) {
      rows.push(...mine);
      continue;
    }
    const bundled = new Set(toBundle.map((row) => row.id));
    rows = [...rows, ...mine.filter((row) => !bundled.has(row.id)), await bundle(tx, toBundle)];
  }

  const profiles = await getNotificationProfiles(tx, memberIds);
  const names = await getMemberNames(
    tx,
    rows.flatMap((row) => (row.actor_member_id ? [row.actor_member_id] : [])),
  );
  const deliveryOf = new Map(
    delivered.map((each) => [`${each.queue_id}:${each.subscription_id}`, each]),
  );
  const now = new Date();
  const work: Attempt[] = [];
  for (const row of rows) {
    const profile = profiles.get(row.member_id);
    if (!profile) continue;
    let written: { title: string; body: string };
    try {
      written = writeNotification(
        { type: row.type, actorMemberId: row.actor_member_id, params: row.params },
        { language: profile.language, timeZone: profile.timeZone, people: names },
      );
    } catch (error) {
      // A row whose values its text can't use (a bug, or older code) is
      // finished without a push, so it never holds up everyone else's.
      log.error("A notification couldn't be written; it's left in the list unsent", {
        type: row.type,
        error,
      });
      await tx
        .updateTable("notifications.queue")
        .set({ sent_at: sql`now()`, claimed_until: null })
        .where("id", "=", row.id)
        .execute();
      continue;
    }
    // Only what the device shows (AC-7.2): the text, the link, the buttons and the id.
    const payload: PushPayload = {
      id: row.id,
      title: written.title,
      body: written.body,
      link: row.link,
      actions: actionButtons(row.actions, profile.language),
    };
    for (const device of devices.filter((each) => each.member_id === row.member_id)) {
      if (isDue(deliveryOf.get(`${row.id}:${device.id}`), now)) {
        work.push({ row, device, payload });
      }
    }
  }
  return { claimed: claimed.length, rows, work };
}

/** Whether a device should get the row now: not yet sent, not given up, not waiting to retry. */
function isDue(delivery: DeliveryRow | undefined, now: Date): boolean {
  if (!delivery) return true;
  if (delivery.sent_at !== null || delivery.attempts >= MAX_ATTEMPTS) return false;
  return delivery.next_attempt_at === null || delivery.next_attempt_at <= now;
}

/** Step 3: one device's result. */
async function record(tx: Transaction, attempt: Attempt, outcome: PushOutcome, now: Date) {
  const { row, device } = attempt;
  const previous = await tx
    .selectFrom("notifications.deliveries")
    .select("attempts")
    .where("queue_id", "=", row.id)
    .where("subscription_id", "=", device.id)
    .executeTakeFirst();
  const attempts = Math.min((previous?.attempts ?? 0) + 1, MAX_ATTEMPTS);

  const result =
    outcome.kind === "sent"
      ? { sent_at: now, attempts, next_attempt_at: null, last_error: null }
      : outcome.kind === "retry"
        ? { attempts, next_attempt_at: nextAttemptAt(attempts, now), last_error: outcome.error }
        : // Gone or refused for good: no more attempts for this device.
          { attempts: MAX_ATTEMPTS, next_attempt_at: null, last_error: outcome.error };

  await tx
    .insertInto("notifications.deliveries")
    .values({
      house_id: row.house_id,
      member_id: row.member_id,
      queue_id: row.id,
      subscription_id: device.id,
      ...result,
    })
    .onConflict((conflict) =>
      conflict.columns(["queue_id", "subscription_id"]).doUpdateSet({
        ...result,
        updated_at: sql`now()`,
      }),
    )
    .execute();

  if (outcome.kind === "sent") {
    await tx
      .updateTable("notifications.push_subscriptions")
      .set({ last_used_at: now })
      .where("id", "=", device.id)
      .execute();
  }
  if (outcome.kind === "gone") {
    // The push service says the device is gone: it's turned off (AC-1.7).
    await tx
      .updateTable("notifications.push_subscriptions")
      .set({ failed_at: now, deleted_at: now })
      .where("id", "=", device.id)
      .where("deleted_at", "is", null)
      .execute();
  }
}

/**
 * A row is sent once every device still on has a result: sent, or given up.
 * A person with no device has nothing to wait for. The others are released
 * for the next run, which tries their devices again when a retry is due.
 */
async function markFinished(tx: Transaction, rows: ClaimedRow[]) {
  if (rows.length === 0) return;
  const ids = rows.map((row) => row.id);
  await sql`
    update notifications.queue q
    set sent_at = now(), claimed_until = null
    where q.id = any(${ids}::uuid[])
      and q.sent_at is null
      and not exists (
        select 1 from notifications.push_subscriptions s
        where s.member_id = q.member_id and s.deleted_at is null
          and not exists (
            select 1 from notifications.deliveries d
            where d.queue_id = q.id and d.subscription_id = s.id and d.deleted_at is null
              and (d.sent_at is not null or d.attempts >= ${MAX_ATTEMPTS})))
  `.execute(tx);
  // The rest wait for their next retry: claimed until then, so runs before it
  // skip them instead of taking them again and again. Rows not tried yet
  // (the run ran out of time) are free for the next run at once.
  await sql`
    update notifications.queue q
    set claimed_until = case
      when exists (
        select 1 from notifications.push_subscriptions s
        where s.member_id = q.member_id and s.deleted_at is null
          and not exists (
            select 1 from notifications.deliveries d
            where d.queue_id = q.id and d.subscription_id = s.id and d.deleted_at is null))
      then null
      else (
        select min(d.next_attempt_at) from notifications.deliveries d
        where d.queue_id = q.id and d.deleted_at is null and d.sent_at is null
          and d.attempts < ${MAX_ATTEMPTS} and d.next_attempt_at > now())
      end
    where q.id = any(${ids}::uuid[]) and q.sent_at is null
  `.execute(tx);
}

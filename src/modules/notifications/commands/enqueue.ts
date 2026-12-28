import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import { isProduction } from "@/lib/env";
import { readReleaseSwitch } from "@/lib/release";
import { getNotificationProfiles, listAdults } from "@/modules/identity";

import { refusalsAsNotificationErrors } from "../errors";
import { PARAMS_SCHEMAS } from "../messages";
import { typeActions } from "../rules/catalog";
import { quietUntil, type QuietPeriodRule } from "../rules/quiet";
import { actionsSchema, idSchema, linkSchema, notificationTypeSchema } from "../schemas";

const SUBJECT_TYPES = [
  "task",
  "event",
  "series",
  "trip",
  "bill_period",
  "spreadsheet",
  "calendar",
] as const;

export const enqueueSchema = z
  .object({
    houseId: idSchema,
    recipients: idSchema.array().max(50),
    /** Who caused it: never notified about it (AC-3.7). Null for a job's notifications. */
    actorMemberId: idSchema.nullish(),
    type: notificationTypeSchema,
    /** What it's about, so it can be withdrawn and its buttons checked (AC-2.7, AC-5.6). */
    subject: z.object({ type: z.enum(SUBJECT_TYPES), id: z.string().min(1).max(100) }).nullish(),
    params: z.unknown(),
    link: linkSchema,
    actions: actionsSchema.default([]),
    /** Once-only key (research R11): a person who already has it gets nothing new. */
    dedupeKey: z.string().min(1).max(200).nullish(),
  })
  .superRefine((input, context) => {
    const params = PARAMS_SCHEMAS[input.type].safeParse(input.params);
    if (!params.success) {
      context.addIssue({ code: "custom", path: ["params"], message: "values don't fit the type" });
    }
    const allowed: readonly string[] = typeActions(input.type);
    if (input.actions.some((action) => !allowed.includes(action))) {
      context.addIssue({ code: "custom", path: ["actions"], message: "not this type's buttons" });
    }
  });

export type EnqueueInput = z.input<typeof enqueueSchema>;

/**
 * Adds a notification for each recipient (spec 008,
 * contracts/notifications-module.md), in the caller's transaction, so it
 * exists only if the change that caused it saved. Answers how many were added.
 *
 * Left out: the person who caused it (AC-3.7); anyone not an active adult of
 * the house (AC-3.11); a once-only key the person already has (R11). Every
 * row is kept in the person's list (AC-2.1). When its phone notification
 * may go (`deliver_after`):
 * - now, normally;
 * - when their quiet period ends, if they're in one (AC-5.4);
 * - never, if they turned the type off (AC-5.2) or their quiet periods cover
 *   the whole week.
 *
 * In production with the `notifications` switch off it adds nothing (AC-7.4).
 */
export async function enqueue(
  tx: Transaction,
  input: EnqueueInput,
  now: Date = new Date(),
): Promise<number> {
  const notification = enqueueSchema.parse(input);
  if (isProduction(process.env) && !(await readReleaseSwitch(tx, "notifications"))) return 0;

  const adults = new Set(await listAdults(tx, notification.houseId));
  const recipients = [...new Set(notification.recipients)].filter(
    (id) => id !== notification.actorMemberId && adults.has(id),
  );
  if (recipients.length === 0) return 0;

  return refusalsAsNotificationErrors(async () => {
    const profiles = await getNotificationProfiles(tx, recipients);
    const settings = await sql<{
      member_id: string;
      types_off: string[];
      periods: QuietPeriodRule[];
    }>`
      select member_id, types_off, periods
      from notifications.delivery_settings(${recipients}::uuid[])
    `.execute(tx);
    const settingsOf = new Map(settings.rows.map((row) => [row.member_id, row]));

    let added = 0;
    for (const recipient of recipients) {
      const profile = profiles.get(recipient);
      if (!profile) continue;
      const mine = settingsOf.get(recipient);
      const deliverAfter = whenToPush(
        mine?.types_off.includes(notification.type) ?? false,
        mine?.periods ?? [],
        now,
        profile.timeZone,
      );
      const result = await sql<{ added: boolean }>`
        select notifications.add_notification(
          ${recipient}::uuid,
          ${notification.type},
          ${notification.actorMemberId ?? null}::uuid,
          ${notification.subject?.type ?? null},
          ${notification.subject?.id ?? null},
          (${JSON.stringify(notification.params ?? {})}::text)::jsonb,
          ${notification.link},
          ${notification.actions}::text[],
          ${notification.dedupeKey ?? null},
          ${deliverAfter === "now" ? sql`now()` : sql`${deliverAfter}::timestamptz`}
        ) as added
      `.execute(tx);
      if (result.rows[0]?.added) added += 1;
    }
    return added;
  });
}

/**
 * When the phone notification may go: "now" (by the database's clock, which
 * the sender also uses), when a quiet period ends, or null for never (it's
 * only in the list).
 */
function whenToPush(
  typeOff: boolean,
  periods: QuietPeriodRule[],
  now: Date,
  timeZone: string,
): Date | "now" | null {
  if (typeOff) return null;
  const until = quietUntil(periods, now, timeZone);
  if (until === "never") return null;
  return until ?? "now";
}

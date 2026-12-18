import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { NotificationError, refusalsAsNotificationErrors } from "../errors";
import { SETTING_TYPES } from "../rules/catalog";
import { idSchema, quietPeriodSchema } from "../schemas";

/**
 * A person's own notification settings (spec 008, AC-5.1, AC-5.3;
 * contracts/notifications-module.md "Personal settings"). Each changes only
 * the caller's rows (the own-member rules check it too), and applies to
 * notifications made after it (research R8).
 */

export const typeEnabledSchema = z.object({
  type: z.enum(SETTING_TYPES),
  enabled: z.boolean(),
});

/**
 * Turns one type on or off for the caller (AC-5.1, AC-5.2): off, its phone
 * notifications aren't sent, but it's still in the list.
 */
export async function setTypeEnabled(tx: Transaction, input: unknown): Promise<void> {
  const { type, enabled } = typeEnabledSchema.parse(input);
  const { member, house } = await requireMember(tx);
  await refusalsAsNotificationErrors(() =>
    tx
      .insertInto("notifications.preferences")
      .values({ house_id: house.id, member_id: member.id, type, enabled })
      .onConflict((conflict) =>
        conflict
          .columns(["member_id", "type"])
          .where("deleted_at", "is", null)
          .doUpdateSet({ enabled: sql`excluded.enabled` }),
      )
      .execute(),
  );
}

/**
 * Adds a quiet period for the caller (AC-5.3): "every day" from a time to a
 * time, or from a day and time to a day and time, on the house's clocks.
 * At most 10 (`invalid` for an 11th). Answers its id.
 */
export async function addQuietPeriod(tx: Transaction, input: unknown): Promise<string> {
  const period = quietPeriodSchema.safeParse(input);
  if (!period.success) throw new NotificationError("invalid");
  const { member, house } = await requireMember(tx);
  const row = await refusalsAsNotificationErrors(() =>
    tx
      .insertInto("notifications.quiet_hours")
      .values({
        house_id: house.id,
        member_id: member.id,
        start_day: period.data.startDay,
        end_day: period.data.endDay,
        start_time: period.data.startTime,
        end_time: period.data.endTime,
      })
      .returning("id")
      .executeTakeFirstOrThrow(),
  );
  return row.id;
}

/** Removes one of the caller's quiet periods (AC-5.3); `not-found` for anyone else's. */
export async function removeQuietPeriod(tx: Transaction, periodId: unknown): Promise<void> {
  const id = idSchema.safeParse(periodId);
  if (!id.success) throw new NotificationError("not-found");
  const { member } = await requireMember(tx);
  const row = await tx
    .updateTable("notifications.quiet_hours")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", id.data)
    .where("member_id", "=", member.id)
    .where("deleted_at", "is", null)
    .returning("id")
    .executeTakeFirst();
  if (!row) throw new NotificationError("not-found");
}

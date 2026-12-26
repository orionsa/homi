import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { refusalsAsNotificationErrors } from "../errors";
import { notificationTypeSchema } from "../schemas";

export const withdrawSchema = z.object({
  subject: z.object({
    type: z.enum(["task", "event", "series", "trip", "bill_period", "spreadsheet", "calendar"]),
    id: z.string().min(1).max(100),
  }),
  types: notificationTypeSchema.array().min(1).max(10),
});

/**
 * Takes back notifications that no longer apply (spec 008, research R5,
 * AC-5.6): unsent ones of these types about this subject are never pushed,
 * and stay in the list. In the caller's transaction, with the change that
 * made them not apply. Answers how many were withdrawn.
 */
export async function withdraw(
  tx: Transaction,
  input: z.input<typeof withdrawSchema>,
): Promise<number> {
  const { subject, types } = withdrawSchema.parse(input);
  return refusalsAsNotificationErrors(async () => {
    const result = await sql<{ withdrawn: number }>`
      select notifications.withdraw_notifications(
        ${subject.type}, ${subject.id}, ${types}::text[]
      ) as withdrawn
    `.execute(tx);
    return result.rows[0]?.withdrawn ?? 0;
  });
}

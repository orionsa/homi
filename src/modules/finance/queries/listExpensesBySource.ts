import { toAgorot } from "@/lib/money";
import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { expenseSourceSchema, idSchema } from "../schemas";

export type SourcedExpense = {
  id: string;
  /** The record it came from: for "shopping", the trip. */
  sourceId: string;
  isMust: boolean;
  /** Its amount now, in agorot (it may have been changed in money). */
  amount: number;
  /** Deleted in money (it can be restored there). */
  deleted: boolean;
};

/**
 * The expenses that came from some records of another module, as they are
 * now in money (spec 005, AC-5.3; research R5): shopping history shows a
 * trip's amounts from here, so history and money never disagree. Deleted
 * expenses are included, marked. Only the caller's house. Sorted by record,
 * then must before nice-to-have. At most 500 records at a time: a longer
 * history is read page by page.
 */
export async function listExpensesBySource(
  tx: Transaction,
  source: unknown,
  sourceIds: readonly unknown[],
): Promise<SourcedExpense[]> {
  const { house } = await requireMember(tx);
  const from = expenseSourceSchema.parse(source);
  const ids = idSchema.array().max(500).parse(sourceIds);
  if (ids.length === 0) return [];
  const rows = await tx
    .selectFrom("finance.expenses")
    .select(["id", "source_id", "is_must", "amount", "deleted_at"])
    .where("house_id", "=", house.id)
    .where("source", "=", from)
    .where("source_id", "in", ids)
    .orderBy("source_id")
    .orderBy("is_must", "desc")
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    sourceId: row.source_id!,
    isMust: row.is_must,
    amount: toAgorot(row.amount),
    deleted: row.deleted_at !== null,
  }));
}

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

/**
 * Sets who an expense was for (AC-1.4): members no longer named are
 * soft-deleted from it, new ones added. Never used in a total (FR-005).
 */
export async function writeForWhom(
  tx: Transaction,
  houseId: string,
  expenseId: string,
  memberIds: readonly string[],
): Promise<void> {
  const current = await tx
    .selectFrom("finance.expense_for_whom")
    .select(["id", "member_id"])
    .where("expense_id", "=", expenseId)
    .where("deleted_at", "is", null)
    .execute();
  const wanted = new Set(memberIds);
  const gone = current.filter((row) => !wanted.has(row.member_id)).map((row) => row.id);
  if (gone.length > 0) {
    await tx
      .updateTable("finance.expense_for_whom")
      .set({ deleted_at: sql`now()` })
      .where("id", "in", gone)
      .execute();
  }
  const kept = new Set(current.map((row) => row.member_id));
  const added = memberIds.filter((id) => !kept.has(id));
  if (added.length > 0) {
    await tx
      .insertInto("finance.expense_for_whom")
      .values(added.map((member_id) => ({ house_id: houseId, expense_id: expenseId, member_id })))
      .execute();
  }
}

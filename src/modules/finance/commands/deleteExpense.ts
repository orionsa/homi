import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";
import { lockExpense } from "./load-expense";

/**
 * Deletes an expense (spec 003, AC-1.7): a soft delete, so it leaves the
 * month's list and totals at once and can be restored unchanged ("Undo", or
 * "Deleted" in money settings). Its month rows and refunds aren't touched:
 * they only count while the expense isn't deleted (research R10).
 */
export async function deleteExpense(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const expenseId = idSchema.parse(id);
  await lockExpense(tx, house.id, expenseId);
  await tx
    .updateTable("finance.expenses")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", expenseId)
    .execute();
}

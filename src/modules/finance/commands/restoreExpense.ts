import type { Transaction } from "@/lib/db/transaction";

import { checkBudgetAlerts } from "../budget-alerts";
import { requireMember } from "../current";
import { idSchema } from "../schemas";
import { reclaimBillPayment } from "./bill-expense";
import { lockExpense } from "./load-expense";
import { assertImportNotUndone } from "./undoImport";

/**
 * Brings a deleted expense back exactly as it was (spec 003, AC-1.7), with
 * its months and refunds. The commit-time check makes sure its months still
 * add up. One of an undone import is `not-found` (spec 015, AC-5.4).
 */
export async function restoreExpense(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const expenseId = idSchema.parse(id);
  const expense = await lockExpense(tx, house.id, expenseId, { deleted: true });
  // Spec 015, AC-5.4: an undone import's expenses don't come back one by one.
  if (expense.source === "import") {
    await assertImportNotUndone(tx, house.id, expense.sourceId!);
  }
  // From a bill: its payment is confirmed by it again, unless paid again meanwhile.
  await reclaimBillPayment(tx, expense);
  await tx
    .updateTable("finance.expenses")
    .set({ deleted_at: null })
    .where("id", "=", expenseId)
    .execute();
  // Spec 009 (research R3): this month's budget alerts, in the same transaction.
  await checkBudgetAlerts(tx, [expense.categoryId]);
}

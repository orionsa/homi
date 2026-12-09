import type { Transaction } from "@/lib/db/transaction";

import { FinanceError } from "../errors";
import type { LockedExpense } from "./load-expense";

/**
 * What deleting and restoring an expense that a bill's payment became does
 * to that payment (spec 003, research R10):
 *
 * - **Deleted:** the payment goes back to waiting, so the bill isn't silently
 *   lost (it counts as expected or estimated again).
 * - **Restored:** the payment is confirmed by it again. If the payment was
 *   paid again meanwhile, restoring is refused (`paid-again`).
 */
export async function releaseBillPayment(tx: Transaction, expense: LockedExpense): Promise<void> {
  if (expense.source !== "recurring" || expense.sourceId === null) return;
  await tx
    .updateTable("finance.recurring_periods")
    .set({ status: "expected", expense_id: null })
    .where("id", "=", expense.sourceId)
    .where("expense_id", "=", expense.id)
    .execute();
}

export async function reclaimBillPayment(tx: Transaction, expense: LockedExpense): Promise<void> {
  if (expense.source !== "recurring" || expense.sourceId === null) return;
  const period = await tx
    .selectFrom("finance.recurring_periods")
    .select(["id", "status", "expense_id"])
    .where("id", "=", expense.sourceId)
    .where("house_id", "=", expense.houseId)
    .forUpdate()
    .executeTakeFirst();
  if (!period) return;
  if (period.status === "confirmed" && period.expense_id !== expense.id) {
    throw new FinanceError("paid-again");
  }
  await tx
    .updateTable("finance.recurring_periods")
    .set({ status: "confirmed", expense_id: expense.id, deleted_at: null })
    .where("id", "=", period.id)
    .execute();
}

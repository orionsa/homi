import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsFinanceErrors } from "../errors";
import { writeExpenseMonths } from "../expense-months";
import { assertActiveAdult, assertActiveMembers } from "../members";
import { idSchema, updateExpenseSchema } from "../schemas";
import { assertCategoryInHouse } from "./category-check";
import { writeForWhom } from "./for-whom";
import { lockExpense } from "./load-expense";

/**
 * Changes an expense (spec 003, AC-1.6). Any adult may change any field of
 * any expense in the house; what isn't given stays as it was. Its month rows
 * are rewritten in the same transaction, so a new date moves it into its new
 * month. The amount can't go below what was already refunded (AC-5.6,
 * `below-refunds`). A payer who is a former member stays when the payer
 * isn't changed; a newly chosen payer must be an active adult or admin.
 */
export async function updateExpense(tx: Transaction, id: string, input: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const expenseId = idSchema.parse(id);
  const change = updateExpenseSchema.parse(input);
  const current = await lockExpense(tx, house.id, expenseId);

  if (change.categoryId !== undefined && change.categoryId !== current.categoryId) {
    await assertCategoryInHouse(tx, house.id, change.categoryId);
  }
  if (change.paidBy !== undefined && change.paidBy !== current.paidBy) {
    await assertActiveAdult(tx, change.paidBy);
  }
  if (change.forWhom !== undefined) await assertActiveMembers(tx, change.forWhom);

  const amount = change.amount ?? current.amount;
  const paidOn = change.paidOn ?? current.paidOn;

  await refusalsAsFinanceErrors(async () => {
    await tx
      .updateTable("finance.expenses")
      .set({
        amount,
        paid_on: paidOn,
        ...(change.categoryId !== undefined ? { category_id: change.categoryId } : {}),
        ...(change.isMust !== undefined ? { is_must: change.isMust } : {}),
        ...(change.paidBy !== undefined ? { paid_by: change.paidBy } : {}),
        ...(change.paymentMethod !== undefined ? { payment_method: change.paymentMethod } : {}),
        ...(change.description !== undefined ? { description: change.description } : {}),
      })
      .where("id", "=", expenseId)
      .execute();
    await writeExpenseMonths(tx, {
      id: expenseId,
      houseId: house.id,
      amount,
      paidOn,
      coversFrom: current.coversFrom,
      coversMonths: current.coversMonths,
    });
    if (change.forWhom !== undefined) {
      await writeForWhom(tx, house.id, expenseId, change.forWhom);
    }
  });
}

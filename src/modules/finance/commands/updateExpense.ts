import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { checkBudgetAlerts } from "../budget-alerts";
import { requireMember } from "../current";
import { refusalsAsFinanceErrors } from "../errors";
import { writeExpenseMonths } from "../expense-months";
import { assertActiveAdult, assertActiveMembers } from "../members";
import { loadBills } from "../queries/loadBills";
import { idSchema, scopeSchema, updateExpenseSchema } from "../schemas";
import { setBillVersionFrom } from "./bill-versions";
import { assertCategoryInHouse } from "./category-check";
import { writeForWhom } from "./for-whom";
import { assertStoreInHouse } from "./stores";
import { writeExpenseTags } from "./tags";
import { lockExpense } from "./load-expense";

/**
 * Changes an expense (spec 003, AC-1.6). Any adult may change any field of
 * any expense in the house; what isn't given stays as it was. Its month rows
 * are rewritten in the same transaction, so a new date moves it into its new
 * month. The amount can't go below what was already refunded (AC-5.6,
 * `below-refunds`). A payer who is a former member stays when the payer
 * isn't changed; a newly chosen payer must be an active adult or admin.
 *
 * For an expense a recurring bill's payment became (AC-1.8): with `scope`
 * "from-now-on", a change to its amount, category, must, payer or payment
 * method also changes the bill from that payment's due month on. "this"
 * (the default) changes the expense only.
 */
export async function updateExpense(
  tx: Transaction,
  id: string,
  input: unknown,
  scope: string = "this",
): Promise<void> {
  const { house } = await requireMember(tx);
  const expenseId = idSchema.parse(id);
  const change = updateExpenseSchema.parse(input);
  const which = scopeSchema.parse(scope);
  const current = await lockExpense(tx, house.id, expenseId);

  if (change.categoryId !== undefined && change.categoryId !== current.categoryId) {
    await assertCategoryInHouse(tx, house.id, change.categoryId);
  }
  if (change.paidBy !== undefined && change.paidBy !== current.paidBy) {
    await assertActiveAdult(tx, change.paidBy);
  }
  if (change.forWhom !== undefined) await assertActiveMembers(tx, change.forWhom);
  if (change.storeId) await assertStoreInHouse(tx, house.id, change.storeId);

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
        ...(change.storeId !== undefined ? { store_id: change.storeId } : {}),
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
    if (change.tagIds !== undefined) await writeExpenseTags(tx, house.id, expenseId, change.tagIds);
  });

  if (which === "from-now-on" && current.source === "recurring" && current.sourceId !== null) {
    const periodId = current.sourceId;
    await refusalsAsFinanceErrors(() =>
      changeBillFromHere(tx, house.id, periodId, {
        ...(change.amount !== undefined ? { amount: change.amount } : {}),
        ...(change.categoryId !== undefined ? { categoryId: change.categoryId } : {}),
        ...(change.isMust !== undefined ? { isMust: change.isMust } : {}),
        ...(change.paidBy !== undefined ? { payerId: change.paidBy } : {}),
        ...(change.paymentMethod !== undefined ? { paymentMethod: change.paymentMethod } : {}),
      }),
    );
  }
  // Spec 009 (research R3): the old and the new category's budget alerts.
  await checkBudgetAlerts(tx, [current.categoryId, change.categoryId]);
}

/** "From now on" on a bill's expense: the bill changes from that payment's due month on. */
async function changeBillFromHere(
  tx: Transaction,
  houseId: string,
  periodId: string,
  change: Parameters<typeof setBillVersionFrom>[4],
): Promise<void> {
  if (Object.keys(change).length === 0) return;
  const period = await tx
    .selectFrom("finance.recurring_periods")
    .select(["recurring_expense_id", sql<string>`to_char(due_month, 'YYYY-MM')`.as("due_month")])
    .where("id", "=", periodId)
    .where("house_id", "=", houseId)
    .executeTakeFirst();
  if (!period) return;
  const [loaded] = await loadBills(tx, houseId, {
    billId: period.recurring_expense_id,
    forUpdate: true,
  });
  if (!loaded) return;
  await setBillVersionFrom(tx, houseId, loaded, period.due_month, change);
}

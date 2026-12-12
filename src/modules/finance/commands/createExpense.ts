import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { refusalsAsFinanceErrors } from "../errors";
import { writeExpenseMonths } from "../expense-months";
import { assertActiveAdult, assertActiveMembers } from "../members";
import { createExpenseSchema } from "../schemas";
import { assertCategoryInHouse } from "./category-check";
import { writeForWhom } from "./for-whom";
import { assertStoreInHouse } from "./stores";
import { writeExpenseTags } from "./tags";

/**
 * Adds an expense by hand (spec 003, AC-1.2–1.4; FR-001). Only the amount
 * and the category are needed. The rest has defaults: must, today in the
 * house's time zone, the caller as payer, no payment method, source
 * "manual". Its month row is written in the same transaction.
 *
 * @returns the new expense's id
 */
export async function createExpense(tx: Transaction, input: unknown): Promise<string> {
  const { member, house } = await requireMember(tx);
  const expense = createExpenseSchema.parse(input);
  await assertCategoryInHouse(tx, house.id, expense.categoryId);
  const paidBy = expense.paidBy ?? member.id;
  if (expense.paidBy !== undefined) await assertActiveAdult(tx, paidBy);
  const forWhom = expense.forWhom ?? [];
  await assertActiveMembers(tx, forWhom);
  const paidOn = expense.paidOn ?? todayIn(house.timeZone);
  if (expense.storeId) await assertStoreInHouse(tx, house.id, expense.storeId);

  return refusalsAsFinanceErrors(async () => {
    const { id } = await tx
      .insertInto("finance.expenses")
      .values({
        house_id: house.id,
        amount: expense.amount,
        category_id: expense.categoryId,
        is_must: expense.isMust ?? true,
        paid_on: paidOn,
        paid_by: paidBy,
        payment_method: expense.paymentMethod ?? null,
        description: expense.description ?? null,
        store_id: expense.storeId ?? null,
        source: "manual",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await writeExpenseMonths(tx, {
      id,
      houseId: house.id,
      amount: expense.amount,
      paidOn,
      coversFrom: null,
      coversMonths: null,
    });
    await writeForWhom(tx, house.id, id, forWhom);
    if (expense.tagIds) await writeExpenseTags(tx, house.id, id, expense.tagIds);
    return id;
  });
}

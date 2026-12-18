import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { todayIn } from "@/lib/months";

import { checkBudgetAlerts } from "../budget-alerts";
import { requireMember } from "../current";
import { FinanceError, refusalsAsFinanceErrors } from "../errors";
import { refundsOf, writeExpenseMonths } from "../expense-months";
import { idSchema, refundSchema, updateRefundSchema } from "../schemas";
import { lockExpense, type LockedExpense } from "./load-expense";

/**
 * Refunds (spec 003, User Story 5; research R3). A refund belongs to one
 * expense and lowers that expense's months, never the month it arrived.
 *
 * Every change locks the expense's row first, so two refunds at once can't
 * add up to more than the expense, then recounts the expense's month rows
 * (each month's share of the refunds) in the same transaction.
 */

/** Refuses a refund total over the expense, saying how much can still be refunded (AC-5.2). */
function assertWithin(expense: LockedExpense, others: number, amount: number): void {
  if (others + amount > expense.amount) {
    throw new FinanceError("refund-too-large", Math.max(0, expense.amount - others));
  }
}

async function recount(tx: Transaction, expense: LockedExpense): Promise<void> {
  await writeExpenseMonths(tx, {
    id: expense.id,
    houseId: expense.houseId,
    amount: expense.amount,
    paidOn: expense.paidOn,
    coversFrom: expense.coversFrom,
    coversMonths: expense.coversMonths,
  });
  // Spec 009 (research R3): the expense's category's budget alerts. A
  // deleted or restored refund can raise its month's spending again.
  await checkBudgetAlerts(tx, [expense.categoryId]);
}

/** Adds a refund to an expense (AC-5.1–5.3): amount, date received (today), description. */
export async function addRefund(
  tx: Transaction,
  expenseId: string,
  input: unknown,
): Promise<string> {
  const { house } = await requireMember(tx);
  const id = idSchema.safeParse(expenseId);
  if (!id.success) throw new FinanceError("not-found");
  const refund = refundSchema.parse(input);
  const expense = await lockExpense(tx, house.id, id.data);
  assertWithin(expense, await refundsOf(tx, expense.id), refund.amount);
  return refusalsAsFinanceErrors(async () => {
    const { id: refundId } = await tx
      .insertInto("finance.refunds")
      .values({
        house_id: house.id,
        expense_id: expense.id,
        amount: refund.amount,
        received_on: refund.receivedOn ?? todayIn(house.timeZone),
        description: refund.description ?? null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await recount(tx, expense);
    return refundId;
  });
}

/** A refund of the caller's house and its expense, the expense locked. */
async function loadRefund(tx: Transaction, houseId: string, id: string, deleted: boolean) {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const refund = await tx
    .selectFrom("finance.refunds")
    .select(["id", "expense_id", "amount", "deleted_at"])
    .where("id", "=", parsed.data)
    .where("house_id", "=", houseId)
    .executeTakeFirst();
  if (!refund || (refund.deleted_at !== null) !== deleted) throw new FinanceError("not-found");
  const expense = await lockExpense(tx, houseId, refund.expense_id);
  return { refund: { id: refund.id, amount: toAgorot(refund.amount) }, expense };
}

/** Changes a refund (AC-5.7); its expense's months are worked out again. */
export async function updateRefund(tx: Transaction, id: string, input: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const change = updateRefundSchema.parse(input);
  const { refund, expense } = await loadRefund(tx, house.id, id, false);
  if (change.amount !== undefined) {
    assertWithin(expense, (await refundsOf(tx, expense.id)) - refund.amount, change.amount);
  }
  await refusalsAsFinanceErrors(async () => {
    await tx
      .updateTable("finance.refunds")
      .set({
        ...(change.amount !== undefined ? { amount: change.amount } : {}),
        ...(change.receivedOn !== undefined ? { received_on: change.receivedOn } : {}),
        ...(change.description !== undefined ? { description: change.description } : {}),
      })
      .where("id", "=", refund.id)
      .execute();
    await recount(tx, expense);
  });
}

/** Deletes a refund (AC-5.7): its expense counts in full again; "Deleted" can bring it back. */
export async function deleteRefund(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const { refund, expense } = await loadRefund(tx, house.id, id, false);
  await tx
    .updateTable("finance.refunds")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", refund.id)
    .execute();
  await recount(tx, expense);
}

/** Brings a deleted refund back (AC-5.7), unless the expense can't take it any more. */
export async function restoreRefund(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const { refund, expense } = await loadRefund(tx, house.id, id, true);
  assertWithin(expense, await refundsOf(tx, expense.id), refund.amount);
  await tx
    .updateTable("finance.refunds")
    .set({ deleted_at: null })
    .where("id", "=", refund.id)
    .execute();
  await recount(tx, expense);
}

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { addMonths, firstDayOf, monthOf, type Day, type Month } from "@/lib/months";

import { refundShares } from "./arithmetic/refundShares";
import { splitOverMonths } from "./arithmetic/splitOverMonths";
import { FinanceError } from "./errors";

/**
 * An expense's month rows (spec 003, research R2, R3; data-model.md
 * finance.expense_months): the one place that writes them.
 *
 * Every change to an expense's amount, date or covered months, and every
 * change to its refunds, ends here, in the same transaction:
 *
 * 1. Which months: `covers_from` and the months after it when the expense is
 *    spread, otherwise the month of its date.
 * 2. Each month's part: `splitOverMonths` (leftover agorot in the first).
 * 3. Each month's share of the refunds: `refundShares` (never above the part).
 * 4. Rows for months it no longer covers are soft-deleted; the others are
 *    updated or added.
 *
 * At commit the database checks the result again (`finance.check_expense`):
 * a wrong number here fails the whole change instead of being saved.
 */

export type ExpenseShape = {
  id: string;
  houseId: string;
  amount: number;
  paidOn: Day;
  /** For a spread expense: its first month and how many months. */
  coversFrom: Month | null;
  coversMonths: number | null;
};

/** The months an expense counts in, in order. */
export function monthsOf(
  expense: Pick<ExpenseShape, "paidOn" | "coversFrom" | "coversMonths">,
): Month[] {
  if (expense.coversFrom !== null && expense.coversMonths !== null) {
    const from = expense.coversFrom;
    return Array.from({ length: expense.coversMonths }, (_, index) => addMonths(from, index));
  }
  return [monthOf(expense.paidOn)];
}

/** What an expense's refunds that aren't deleted add up to, in agorot. */
export async function refundsOf(tx: Transaction, expenseId: string): Promise<number> {
  const row = await tx
    .selectFrom("finance.refunds")
    .select(sql<string>`coalesce(sum(amount), 0)`.as("total"))
    .where("expense_id", "=", expenseId)
    .where("deleted_at", "is", null)
    .executeTakeFirstOrThrow();
  return toAgorot(row.total);
}

/**
 * Rewrites an expense's month rows from its amount, months and refunds.
 * Refuses with `below-refunds` when the refunds are more than the amount
 * (AC-5.6); callers that add refunds check `refund-too-large` first.
 */
export async function writeExpenseMonths(tx: Transaction, expense: ExpenseShape): Promise<void> {
  const months = monthsOf(expense);
  const parts = splitOverMonths(expense.amount, months.length);
  const refunded = await refundsOf(tx, expense.id);
  if (refunded > expense.amount) throw new FinanceError("below-refunds");
  const shares = refundShares(parts, refunded);

  const existing = await tx
    .selectFrom("finance.expense_months")
    .select(["id", sql<string>`to_char(month, 'YYYY-MM')`.as("month")])
    .where("expense_id", "=", expense.id)
    .where("deleted_at", "is", null)
    .execute();
  const byMonth = new Map(existing.map((row) => [row.month, row.id]));

  // Months it no longer covers go first, so a month can be added again.
  const stale = existing.filter((row) => !months.includes(row.month)).map((row) => row.id);
  if (stale.length > 0) {
    await tx
      .updateTable("finance.expense_months")
      .set({ deleted_at: sql`now()` })
      .where("id", "in", stale)
      .execute();
  }

  for (const [index, month] of months.entries()) {
    const amount = parts[index] ?? 0;
    const share = shares[index] ?? 0;
    const id = byMonth.get(month);
    if (id) {
      await tx
        .updateTable("finance.expense_months")
        .set({ amount, refunded: share })
        .where("id", "=", id)
        .execute();
    } else {
      await tx
        .insertInto("finance.expense_months")
        .values({
          house_id: expense.houseId,
          expense_id: expense.id,
          month: firstDayOf(month),
          amount,
          refunded: share,
        })
        .execute();
    }
  }
}

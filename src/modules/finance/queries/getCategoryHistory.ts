import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { addMonths, monthOf, todayIn, type Month } from "@/lib/months";

import { monthlyAverage } from "../arithmetic/averages";
import { budgetFor, type BudgetRow } from "../arithmetic/budgetMonth";
import { requireMember } from "../current";
import { FinanceError } from "../errors";
import { idSchema, monthSchema } from "../schemas";
import { TREND_MONTHS } from "./getDashboard";
import { monthTotals } from "./monthTotals";

/** One category over the 12 months ending at a month (contracts `CategoryHistory`). */
export type CategoryHistory = {
  categoryId: string;
  hidden: boolean;
  /** Oldest first. `total` is null before the house's first data (a gap, not ₪0). */
  months: { month: Month; total: number | null; notYetReal: number; budget: number | null }[];
  /** The 12 months' total. */
  total: number;
  /** Over the months with data up to the current month; null with none (research R14). */
  average: number | null;
};

/**
 * A category's page (spec 009, User Story 10; research R14), for the
 * caller's house only:
 *
 * - **each month's total** and its expected or estimated part come from
 *   `monthTotals`, the dashboard's own numbers, so a column always equals
 *   that month's pie slice (AC-10.1);
 * - **the budget that applied** each month comes from the category's budget
 *   rows (`budgetFor`), so the line steps where the budget changed (AC-10.2);
 * - **the total** adds up the 12 months; **the average** counts only the
 *   months with data, from the house's first month to the current one, and
 *   is rounded to the nearest agora (AC-10.3).
 *
 * A hidden category works the same; a deleted one, or one that isn't the
 * house's, is `not-found` (AC-10.5).
 */
export async function getCategoryHistory(
  tx: Transaction,
  categoryId: string,
  month: string,
): Promise<CategoryHistory> {
  const { house } = await requireMember(tx);
  const parsed = idSchema.safeParse(categoryId);
  if (!parsed.success) throw new FinanceError("not-found");
  const picked = monthSchema.parse(month);
  const category = await tx
    .selectFrom("finance.categories")
    .select(["id", "hidden"])
    .where("id", "=", parsed.data)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!category) throw new FinanceError("not-found");

  const months = Array.from({ length: TREND_MONTHS }, (_, index) =>
    addMonths(picked, index - (TREND_MONTHS - 1)),
  );
  const totals = await monthTotals(tx, house, months);
  const budgetRows = await tx
    .selectFrom("finance.budgets")
    .select([sql<string>`to_char(starts_on, 'YYYY-MM')`.as("starts_on"), "amount"])
    .where("house_id", "=", house.id)
    .where("category_id", "=", category.id)
    .where("deleted_at", "is", null)
    .execute();
  const rows: BudgetRow[] = budgetRows.map((row) => ({
    startsOn: row.starts_on,
    amount: row.amount === null ? null : toAgorot(row.amount),
  }));

  const current = monthOf(todayIn(house.timeZone));
  let total = 0;
  let averaged = 0;
  let monthsWithData = 0;
  const history = months.map((each) => {
    const summary = totals.get(each) ?? null;
    const part = summary?.categories.find((row) => row.categoryId === category.id);
    const monthTotal = summary === null ? null : (part?.total ?? 0);
    if (monthTotal !== null) {
      total += monthTotal;
      if (each <= current) {
        averaged += monthTotal;
        monthsWithData += 1;
      }
    }
    return {
      month: each,
      total: monthTotal,
      notYetReal: part?.notYetReal ?? 0,
      budget: budgetFor(rows, each),
    };
  });

  return {
    categoryId: category.id,
    hidden: category.hidden,
    months: history,
    total,
    average: monthlyAverage(averaged, monthsWithData),
  };
}

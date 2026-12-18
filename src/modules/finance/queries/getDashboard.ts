import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn, type Month } from "@/lib/months";

import { compareMonths, type MonthComparisonFigures } from "../arithmetic/compareMonths";
import type { MonthSummary } from "../arithmetic/summarizeMonth";
import { trendOf, type TrendMonth } from "../arithmetic/trend";
import { upcomingLarge, UPCOMING_MONTHS, type UpcomingPayment } from "../arithmetic/upcoming";
import { requireMember } from "../current";
import { compareSchema, monthSchema, type Compare } from "../schemas";
import { budgetProgressIn, type BudgetProgress } from "./getBudgetProgress";
import { loadBills, periodsOf } from "./loadBills";
import { monthSummaries } from "./monthTotals";
import { storeTotals, type StoreTotal } from "./storeTotals";
import { tagTotalsOf, type TagTotal } from "./tags";

/** How many months the trend shows, ending at the picked month (AC-3.5). */
export const TREND_MONTHS = 12;

/** The picked month against another (contracts `MonthComparison`, research R13). */
export type MonthComparison = MonthComparisonFigures & {
  /** The month compared with: the previous one, or the same month last year. */
  other: Month;
};

/**
 * The dashboard of one month (spec 009, contracts/finance-module.md
 * `Dashboard`). All amounts in agorot.
 */
export type Dashboard = {
  month: Month;
  isCurrentMonth: boolean;
  /** Spec 003's month summary, unchanged: tiles, categories, must / nice. */
  summary: MonthSummary;
  /** "month": the previous month (the default); "year": the same month last year. */
  compare: Compare;
  /** Null when the other month is before the house's first data (AC-9.4). */
  comparison: MonthComparison | null;
  /** The 12 months ending at the picked month, oldest first; null figures before the house's first data. */
  trend: TrendMonth[];
  budgets: BudgetProgress;
  /** Largest first; only stores with spending this month. */
  stores: StoreTotal[];
  /** Not archived, largest first, all-time totals. */
  tags: TagTotal[];
  /** Yearly and every-2-months payments in the next 3 months; [] unless the current month is picked. */
  upcoming: UpcomingPayment[];
  /** For the month picker: back to the first month with data, on to the last month with any. */
  range: { first: Month | null; last: Month };
};

/**
 * Everything the dashboard shows for a month, in the caller's transaction
 * and for the caller's house only (AC-8.2; research R5, R7–R9):
 *
 * - **the summary, the trend and the comparison** come from one
 *   `monthSummaries` call over the 13 months ending at the picked month (the
 *   trend's 12 and the same month last year), the same code as spec 003's
 *   month summary, so the tiles, the expense list and the comparison can't
 *   disagree (AC-3.2, AC-9.6);
 * - **budgets**: each bar's spent amount is the category's total in that
 *   summary (AC-4.2);
 * - **stores**, **tags** and **upcoming large expenses**, the last only for
 *   the current month (AC-6.3).
 */
export async function getDashboard(
  tx: Transaction,
  month: string,
  compareWith: string = "month",
): Promise<Dashboard> {
  const { house } = await requireMember(tx);
  const picked = monthSchema.parse(month);
  const compare = compareSchema.parse(compareWith);
  const today = todayIn(house.timeZone);
  const current = monthOf(today);

  const months = Array.from({ length: TREND_MONTHS }, (_, index) =>
    addMonths(picked, index - (TREND_MONTHS - 1)),
  );
  const lastYear = addMonths(picked, -12);
  const { summaries, firstMonth, categoryOrder } = await monthSummaries(tx, house, [
    lastYear,
    ...months,
  ]);
  const summary = summaries.get(picked)!;
  const withData = (each: Month) => firstMonth !== null && each >= firstMonth;
  const trendTotals = new Map<Month, MonthSummary | null>();
  for (const each of months) {
    trendTotals.set(each, withData(each) ? summaries.get(each)! : null);
  }

  // Research R13: against the previous month or the same month last year,
  // nothing when that month is before the house's first data (AC-9.4).
  const other = compare === "year" ? lastYear : addMonths(picked, -1);
  const comparison: MonthComparison | null = withData(other)
    ? { other, ...compareMonths(summary, summaries.get(other)!, categoryOrder) }
    : null;

  const budgets = await budgetProgressIn(tx, house, picked, summary);
  const stores = await storeTotals(tx, house.id, picked);
  const tags = await tagTotalsOf(tx, house.id);

  let upcoming: UpcomingPayment[] = [];
  if (picked === current) {
    const bills = await loadBills(tx, house.id);
    upcoming = upcomingLarge(
      bills.map((loaded) => ({
        billId: loaded.id,
        name: loaded.name,
        frequency: loaded.bill.frequency,
        periods: periodsOf(loaded, addMonths(current, UPCOMING_MONTHS), today),
      })),
      current,
    );
  }

  // The picker goes on to the last month with an expense row (a future-dated
  // expense), and at least to this month. Unpaid bills count only once
  // their month has begun, so they never reach past this month.
  const latest = await sql<{ month: string | null }>`
    select to_char(max(em.month), 'YYYY-MM') as month
    from finance.expense_months em
    join finance.expenses e on e.id = em.expense_id
    where em.house_id = ${house.id} and em.deleted_at is null and e.deleted_at is null`.execute(tx);
  const lastWithData = latest.rows[0]?.month ?? null;

  return {
    month: picked,
    isCurrentMonth: picked === current,
    summary,
    compare,
    comparison,
    trend: trendOf(months, trendTotals),
    budgets,
    stores,
    tags,
    upcoming,
    range: {
      first: firstMonth,
      last: lastWithData !== null && lastWithData > current ? lastWithData : current,
    },
  };
}

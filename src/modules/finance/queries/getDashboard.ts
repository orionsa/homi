import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn, type Month } from "@/lib/months";

import type { MonthSummary } from "../arithmetic/summarizeMonth";
import { trendOf, type TrendMonth } from "../arithmetic/trend";
import { upcomingLarge, UPCOMING_MONTHS, type UpcomingPayment } from "../arithmetic/upcoming";
import { requireMember } from "../current";
import { monthSchema } from "../schemas";
import { budgetProgressIn, type BudgetProgress } from "./getBudgetProgress";
import { loadBills, periodsOf } from "./loadBills";
import { monthSummaries } from "./monthTotals";
import { storeTotals, type StoreTotal } from "./storeTotals";
import { tagTotalsOf, type TagTotal } from "./tags";

/** How many months the trend shows, ending at the picked month (AC-3.5). */
export const TREND_MONTHS = 12;

/**
 * The dashboard of one month (spec 009, contracts/finance-module.md
 * `Dashboard`). All amounts in agorot. (`compare` and `comparison` come with
 * T014.)
 */
export type Dashboard = {
  month: Month;
  isCurrentMonth: boolean;
  /** Spec 003's month summary, unchanged: tiles, categories, must / nice. */
  summary: MonthSummary;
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
 * - **the summary and the trend** come from one `monthSummaries` call over
 *   the 12 months, the same code as spec 003's month summary, so the tiles
 *   and the expense list can't disagree (AC-3.2);
 * - **budgets**: each bar's spent amount is the category's total in that
 *   summary (AC-4.2);
 * - **stores**, **tags** and **upcoming large expenses**, the last only for
 *   the current month (AC-6.3).
 */
export async function getDashboard(tx: Transaction, month: string): Promise<Dashboard> {
  const { house } = await requireMember(tx);
  const picked = monthSchema.parse(month);
  const today = todayIn(house.timeZone);
  const current = monthOf(today);

  const months = Array.from({ length: TREND_MONTHS }, (_, index) =>
    addMonths(picked, index - (TREND_MONTHS - 1)),
  );
  const { summaries, firstMonth } = await monthSummaries(tx, house, months);
  const summary = summaries.get(picked)!;
  const trendTotals = new Map<Month, MonthSummary | null>();
  for (const [each, totals] of summaries) {
    trendTotals.set(each, firstMonth !== null && each >= firstMonth ? totals : null);
  }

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

import type { Month } from "@/lib/months";

import type { MonthSummary } from "./summarizeMonth";

/**
 * A month's figures as the trend draws them (spec 009, contracts
 * `Dashboard.trend`; research R5, R6): income, expenses, how much of the
 * expenses isn't real yet (expected plus estimated, drawn hatched), and
 * what's left.
 *
 * A month before the house's first data has no figures at all (`null`), so
 * the chart draws a gap there and not a ₪0 column (AC-3.5).
 */
export type TrendTotals = { income: number; expenses: number; notYetReal: number; left: number };

export type TrendMonth = { month: Month; totals: TrendTotals | null };

export function trendTotals(summary: MonthSummary | null): TrendTotals | null {
  if (summary === null) return null;
  return {
    income: summary.income,
    expenses: summary.expenses,
    notYetReal: summary.expected + summary.estimated,
    left: summary.left,
  };
}

/** The trend's months, oldest first, from the months' summaries (`monthTotals`). */
export function trendOf(
  months: readonly Month[],
  totals: ReadonlyMap<Month, MonthSummary | null>,
): TrendMonth[] {
  return months.map((month) => ({ month, totals: trendTotals(totals.get(month) ?? null) }));
}

import type { Month } from "@/lib/months";

import { monthlyAverage } from "./averages";
import type { MonthSummary } from "./summarizeMonth";

/** A year's figures (contracts `YearView`, without its months and range). All in agorot. */
export type YearFigures = {
  totals: {
    income: number;
    expenses: number;
    left: number;
    expected: number;
    estimated: number;
    must: number;
    niceToHave: number;
  };
  /** Categories with spending in the year, largest total first. */
  categories: { categoryId: string; total: number; average: number | null }[];
};

/**
 * A calendar year from its months (spec 009, User Story 12; research R16).
 * `months` are the year's twelve months with their summaries, `null` before
 * the house's first data.
 *
 * - **Every total is the sum of its months'**, so the year equals its
 *   months' dashboards to the agora (AC-12.2, AC-12.5). A month without
 *   data counts as nothing.
 * - **Each category's average** is over the year's months "with data so
 *   far": months with data, up to the current month (AC-12.4). Rounded to
 *   the nearest agora; null when no such month (a year still ahead).
 * - **Categories**, largest total first; equal totals in the house's order.
 */
export function yearTotals(
  months: readonly { month: Month; summary: MonthSummary | null }[],
  currentMonth: Month,
  categoryOrder: readonly string[] = [],
): YearFigures {
  const totals = {
    income: 0,
    expenses: 0,
    left: 0,
    expected: 0,
    estimated: 0,
    must: 0,
    niceToHave: 0,
  };
  const byCategory = new Map<string, { total: number; soFar: number }>();
  let monthsSoFar = 0;
  for (const { month, summary } of months) {
    if (summary === null) continue;
    const soFar = month <= currentMonth;
    if (soFar) monthsSoFar += 1;
    totals.income += summary.income;
    totals.expenses += summary.expenses;
    totals.left += summary.left;
    totals.expected += summary.expected;
    totals.estimated += summary.estimated;
    totals.must += summary.must;
    totals.niceToHave += summary.niceToHave;
    for (const category of summary.categories) {
      const entry = byCategory.get(category.categoryId) ?? { total: 0, soFar: 0 };
      entry.total += category.total;
      if (soFar) entry.soFar += category.total;
      byCategory.set(category.categoryId, entry);
    }
  }

  const position = (id: string) => {
    const index = categoryOrder.indexOf(id);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  const categories = [...byCategory.entries()]
    .filter(([, entry]) => entry.total > 0)
    .map(([categoryId, entry]) => ({
      categoryId,
      total: entry.total,
      average: monthlyAverage(entry.soFar, monthsSoFar),
    }))
    .sort(
      (a, b) =>
        b.total - a.total ||
        position(a.categoryId) - position(b.categoryId) ||
        a.categoryId.localeCompare(b.categoryId),
    );

  return { totals, categories };
}

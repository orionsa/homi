import type { MonthSummary } from "./summarizeMonth";

/**
 * Comparing a month with another (spec 009, User Story 9; research R13;
 * contracts `MonthComparison`, without `other`, which the dashboard adds).
 * All amounts in agorot.
 */
export type MonthComparisonFigures = {
  expenses: { picked: number; other: number; change: number };
  /** Which of the two months include expected or estimated amounts (AC-9.5). */
  estimatesIn: ("picked" | "other")[];
  categories: {
    categoryId: string;
    picked: number;
    other: number;
    /** picked − other: above zero when spending went up. */
    change: number;
    /** The change as a whole percent of `other`, rounded away from zero; "new" when `other` is 0. */
    percent: number | "new";
  }[];
};

/**
 * The picked month against the other one, from their full month summaries
 * (the same totals the dashboard shows for each, estimates included, AC-9.5):
 *
 * - **the expenses** of both and their change;
 * - **each category with spending in either month** (AC-9.1), with both
 *   totals and the change in agorot and percent;
 * - **percent** is the change as a share of the other month, rounded to a
 *   whole percent away from zero, so a real change never shows as 0% (₪1 on
 *   ₪1,000 is +1%); "new" when the other month had nothing; with nothing in
 *   the picked month it's −100% (AC-9.3);
 * - **order**: the largest change in shekels first, up or down; equal
 *   changes in the house's category order (`categoryOrder`), then by id.
 *
 * Whole numbers only: the percent is worked out with integer division.
 */
export function compareMonths(
  picked: MonthSummary,
  other: MonthSummary,
  categoryOrder: readonly string[] = [],
): MonthComparisonFigures {
  const pickedBy = new Map(picked.categories.map((each) => [each.categoryId, each.total]));
  const otherBy = new Map(other.categories.map((each) => [each.categoryId, each.total]));
  const ids = new Set([...pickedBy.keys(), ...otherBy.keys()]);
  const position = (id: string) => {
    const index = categoryOrder.indexOf(id);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };

  const categories = [...ids]
    .map((categoryId) => {
      const now = pickedBy.get(categoryId) ?? 0;
      const before = otherBy.get(categoryId) ?? 0;
      return {
        categoryId,
        picked: now,
        other: before,
        change: now - before,
        percent: percentChange(now, before),
      };
    })
    .filter((row) => row.picked > 0 || row.other > 0)
    .sort(
      (a, b) =>
        Math.abs(b.change) - Math.abs(a.change) ||
        position(a.categoryId) - position(b.categoryId) ||
        a.categoryId.localeCompare(b.categoryId),
    );

  const estimatesIn: ("picked" | "other")[] = [];
  if (picked.includesEstimates) estimatesIn.push("picked");
  if (other.includesEstimates) estimatesIn.push("other");

  return {
    expenses: {
      picked: picked.expenses,
      other: other.expenses,
      change: picked.expenses - other.expenses,
    },
    estimatesIn,
    categories,
  };
}

/** (now − before) as a whole percent of `before`, away from zero; "new" when before is 0. */
export function percentChange(now: number, before: number): number | "new" {
  if (before === 0) return "new";
  const change = now - before;
  const size = Math.abs(change) * 100;
  const whole = (size - (size % before)) / before;
  const rounded = size % before === 0 ? whole : whole + 1;
  return change < 0 ? -rounded : rounded;
}

import { describe, expect, it } from "vitest";

import type { MonthSummary } from "./summarizeMonth";
import { yearTotals } from "./yearTotals";

const summary = (
  categories: [string, number][],
  extra: Partial<MonthSummary> = {},
): MonthSummary => {
  const expenses = categories.reduce((sum, [, total]) => sum + total, 0);
  return {
    income: 1_000_000,
    expenses,
    left: 1_000_000 - expenses,
    expected: 0,
    estimated: 0,
    includesEstimates: false,
    categories: categories.map(([categoryId, total]) => ({ categoryId, total, notYetReal: 0 })),
    must: expenses,
    niceToHave: 0,
    ...extra,
  };
};

const year = (summaries: (MonthSummary | null)[]) =>
  summaries.map((each, index) => ({
    month: `2027-${String(index + 1).padStart(2, "0")}`,
    summary: each,
  }));

describe("yearTotals", () => {
  it("009 AC-12.4 a category's average counts only the year's months with data so far", () => {
    // No data before March; data March–May; it's May now; June has an expected bill.
    const months = year([
      null,
      null,
      summary([["food", 60_000]]),
      summary([]),
      summary([["food", 90_000]]),
      summary([["food", 30_000]], { expected: 30_000 }),
      ...Array.from({ length: 6 }, () => summary([])),
    ]);
    const figures = yearTotals(months, "2027-05");
    // March, April, May: ₪1,500 over 3 months is ₪500. June's ₪300 counts in
    // the total but not in the average.
    expect(figures.categories).toEqual([{ categoryId: "food", total: 180_000, average: 50_000 }]);
  });

  it("totals are the sums of the months', a month without data counting as nothing", () => {
    const months = year([
      null,
      summary([["food", 10_000]], { estimated: 4_000, niceToHave: 4_000, must: 6_000 }),
      summary([["car", 5_000]], { expected: 5_000 }),
      ...Array.from({ length: 9 }, () => null),
    ]);
    expect(yearTotals(months, "2027-12").totals).toEqual({
      income: 2_000_000,
      expenses: 15_000,
      left: 1_985_000,
      expected: 5_000,
      estimated: 4_000,
      must: 11_000,
      niceToHave: 4_000,
    });
  });

  it("orders categories by total, ties in the house's order; a year ahead has no averages", () => {
    const months = year([
      summary([
        ["b", 1_000],
        ["a", 1_000],
        ["c", 2_000],
      ]),
      ...Array(11).fill(null),
    ]);
    const figures = yearTotals(months, "2026-12", ["b", "a"]);
    expect(figures.categories.map((row) => row.categoryId)).toEqual(["c", "b", "a"]);
    expect(figures.categories.every((row) => row.average === null)).toBe(true);
  });
});

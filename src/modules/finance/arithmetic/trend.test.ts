import { describe, expect, it } from "vitest";

import type { MonthSummary } from "./summarizeMonth";
import { trendOf, trendTotals } from "./trend";

const summary = (overrides: Partial<MonthSummary> = {}): MonthSummary => ({
  income: 1_000_000,
  expenses: 592_000,
  left: 408_000,
  expected: 400_000,
  estimated: 42_000,
  includesEstimates: true,
  categories: [],
  must: 562_000,
  niceToHave: 30_000,
  ...overrides,
});

describe("trendTotals", () => {
  it("takes income, expenses, what's left, and expected plus estimated as not yet real", () => {
    expect(trendTotals(summary())).toEqual({
      income: 1_000_000,
      expenses: 592_000,
      notYetReal: 442_000,
      left: 408_000,
    });
  });

  it("a month with data but nothing in it is zero, not empty", () => {
    const zero = summary({ income: 0, expenses: 0, left: 0, expected: 0, estimated: 0 });
    expect(trendTotals(zero)).toEqual({ income: 0, expenses: 0, notYetReal: 0, left: 0 });
  });
});

describe("trendOf", () => {
  it("009 AC-3.5 months before the house's first data are empty, not zero", () => {
    const totals = new Map<string, MonthSummary | null>([
      ["2027-01", null],
      ["2027-02", null],
      ["2027-03", summary({ income: 0, expenses: 1000, left: -1000, expected: 0, estimated: 0 })],
    ]);
    expect(trendOf(["2027-01", "2027-02", "2027-03", "2027-04"], totals)).toEqual([
      { month: "2027-01", totals: null },
      { month: "2027-02", totals: null },
      { month: "2027-03", totals: { income: 0, expenses: 1000, notYetReal: 0, left: -1000 } },
      // A month that wasn't asked for has no figures either.
      { month: "2027-04", totals: null },
    ]);
  });
});

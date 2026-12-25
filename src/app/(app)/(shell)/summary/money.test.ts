import { describe, expect, it, vi } from "vitest";

import { moneySummary } from "./money";

// "@/ui" would also load the fonts, which need Next.js.
vi.mock("@/ui", async () => await import("@/ui/components/SummaryBars"));

const month = { income: 2_167_300, expenses: 853_690, expected: 420_000, estimated: 45_000 };
const none = { rows: [], total: null };
/** Budgets of `budget` agorot in all, `spent` of them spent, `notYetReal` of that estimated. */
const budgets = (spent: number, budget: number, notYetReal = 0) => ({
  rows: [{ notYetReal }, { notYetReal: 0 }],
  total: { spent, budget },
});
const used = (spent: number, budget: number, notYetReal = 0) =>
  moneySummary({ summary: month, budgets: budgets(spent, budget, notYetReal) })!.budget!;

describe("moneySummary (contracts/summary-cards.md, Money)", () => {
  it("012 AC-3.5 the bars and what's left count budgeted categories only; without budgets there's the number alone", () => {
    expect(moneySummary({ summary: month, budgets: none })).toEqual({
      expenses: 853_690,
      notYetReal: 465_000,
      budget: null,
    });
    // ₪2,106.90 of ₪2,720.00 in budgeted categories, though the month has far more.
    expect(moneySummary({ summary: month, budgets: budgets(210_690, 272_000, 45_000) })).toEqual({
      expenses: 853_690,
      notYetReal: 465_000,
      budget: { left: 61_310, over: 0, bars: { of: 20, filled: 12, hatched: 3 } },
    });
  });

  it("012 AC-3.5 nothing spent fills no bar, a little fills one, and only 100% fills them all", () => {
    const bars = (spent: number) => used(spent, 100_000).bars;
    expect(bars(0)).toEqual({ of: 20, filled: 0, hatched: 0 });
    expect(bars(1)).toEqual({ of: 20, filled: 1, hatched: 0 });
    expect(bars(99_000)).toEqual({ of: 20, filled: 19, hatched: 0 });
    expect(bars(99_999)).toEqual({ of: 20, filled: 19, hatched: 0 });
    expect(bars(100_000)).toEqual({ of: 20, filled: 20, hatched: 0 });
    expect(bars(300_000)).toEqual({ of: 20, filled: 20, hatched: 0 });
  });

  it("012 AC-3.5 what's left is to the agora, and over budget says by how much", () => {
    expect(used(99_999, 100_000)).toMatchObject({ left: 1, over: 0 });
    expect(used(100_000, 100_000)).toMatchObject({ left: 0, over: 0 });
    expect(used(100_001, 100_000)).toMatchObject({ left: 0, over: 1 });
    expect(used(124_000, 100_000)).toMatchObject({ left: 0, over: 24_000 });
  });

  it("012 AC-3.6 an empty month has no card", () => {
    const empty = { income: 0, expenses: 0, expected: 0, estimated: 0 };
    expect(moneySummary({ summary: empty, budgets: none })).toBeNull();
    expect(moneySummary({ summary: empty, budgets: budgets(0, 100_000) })).toBeNull();
    // Income alone isn't an empty month: the number is ₪0.00.
    expect(moneySummary({ summary: { ...empty, income: 100 }, budgets: none })).toMatchObject({
      expenses: 0,
    });
  });
});

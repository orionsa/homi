import { describe, expect, it } from "vitest";

import { compareMonths, percentChange } from "./compareMonths";
import type { MonthSummary } from "./summarizeMonth";

const month = (categories: [string, number][], includesEstimates = false): MonthSummary => {
  const expenses = categories.reduce((sum, [, total]) => sum + total, 0);
  return {
    income: 0,
    expenses,
    left: -expenses,
    expected: 0,
    estimated: 0,
    includesEstimates,
    categories: categories.map(([categoryId, total]) => ({ categoryId, total, notYetReal: 0 })),
    must: expenses,
    niceToHave: 0,
  };
};

describe("compareMonths", () => {
  it("009 AC-9.1 categories are ordered by the largest change in shekels", () => {
    const picked = month([
      ["food_out", 93_000],
      ["supermarket", 342_000],
      ["gifts", 60_000],
    ]);
    const other = month([
      ["food_out", 69_000],
      ["supermarket", 360_000],
      ["car", 5_000],
    ]);
    const result = compareMonths(picked, other, ["supermarket", "food_out", "car", "gifts"]);
    expect(result.categories.map((row) => [row.categoryId, row.change])).toEqual([
      ["gifts", 60_000],
      ["food_out", 24_000],
      ["supermarket", -18_000],
      ["car", -5_000],
    ]);
    expect(result.expenses).toEqual({ picked: 495_000, other: 434_000, change: 61_000 });
    // Food out: +₪240 on ₪690 is +34.8%, shown +35%.
    expect(result.categories[1]!.percent).toBe(35);
    // Supermarket: −₪180 on ₪3,600 is −5%.
    expect(result.categories[2]!.percent).toBe(-5);
  });

  it("ties follow the house's order, then the id", () => {
    const picked = month([
      ["b", 1_000],
      ["a", 1_000],
      ["c", 1_000],
    ]);
    const result = compareMonths(picked, month([]), ["c", "b"]);
    expect(result.categories.map((row) => row.categoryId)).toEqual(["c", "b", "a"]);
  });

  it("009 AC-9.3 nothing before says new and nothing now says −100%", () => {
    const result = compareMonths(month([["gifts", 60_000]]), month([["car", 5_000]]));
    const byId = Object.fromEntries(result.categories.map((row) => [row.categoryId, row]));
    expect(byId.gifts).toMatchObject({ picked: 60_000, other: 0, change: 60_000, percent: "new" });
    expect(byId.car).toMatchObject({ picked: 0, other: 5_000, change: -5_000, percent: -100 });
  });

  it("an unchanged category stays, at 0%", () => {
    const result = compareMonths(month([["car", 5_000]]), month([["car", 5_000]]));
    expect(result.categories).toEqual([
      { categoryId: "car", picked: 5_000, other: 5_000, change: 0, percent: 0 },
    ]);
  });

  it("009 AC-9.5 names the months that include estimates", () => {
    expect(compareMonths(month([], true), month([])).estimatesIn).toEqual(["picked"]);
    expect(compareMonths(month([]), month([], true)).estimatesIn).toEqual(["other"]);
    expect(compareMonths(month([], true), month([], true)).estimatesIn).toEqual([
      "picked",
      "other",
    ]);
    expect(compareMonths(month([]), month([])).estimatesIn).toEqual([]);
  });
});

describe("percentChange", () => {
  it("rounds away from zero, so a real change never shows as 0%", () => {
    // ₪1 on ₪1,000 is +0.1%: +1%, not 0%.
    expect(percentChange(100_100, 100_000)).toBe(1);
    expect(percentChange(99_900, 100_000)).toBe(-1);
    expect(percentChange(150_000, 100_000)).toBe(50);
    expect(percentChange(100_000, 100_000)).toBe(0);
    expect(percentChange(0, 100_000)).toBe(-100);
    expect(percentChange(5, 0)).toBe("new");
  });
});

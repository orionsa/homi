import { describe, expect, it } from "vitest";

import {
  alertToSend,
  budgetFor,
  budgetPercent,
  budgetTone,
  thresholdsReached,
  type BudgetRow,
} from "./budgetMonth";

describe("budgetFor", () => {
  it("009 AC-1.3 a changed budget applies from its month on and earlier months keep theirs", () => {
    const rows: BudgetRow[] = [
      { startsOn: "2027-01", amount: 80_000 },
      { startsOn: "2027-04", amount: 100_000 },
    ];
    expect(budgetFor(rows, "2027-03")).toBe(80_000);
    expect(budgetFor(rows, "2027-04")).toBe(100_000);
    expect(budgetFor(rows, "2027-09")).toBe(100_000);
  });

  it("009 AC-4.6 a past month uses the budget that applied then", () => {
    const rows: BudgetRow[] = [
      { startsOn: "2027-05", amount: 50_000 },
      // A null row ends the budget from June…
      { startsOn: "2027-06", amount: null },
      // …and a later row starts one again in September.
      { startsOn: "2027-09", amount: 70_000 },
      { startsOn: "2027-01", amount: 80_000 },
    ];
    expect(budgetFor(rows, "2026-12")).toBeNull();
    expect(budgetFor(rows, "2027-02")).toBe(80_000);
    expect(budgetFor(rows, "2027-05")).toBe(50_000);
    expect(budgetFor(rows, "2027-06")).toBeNull();
    expect(budgetFor(rows, "2027-08")).toBeNull();
    expect(budgetFor(rows, "2027-09")).toBe(70_000);
    expect(budgetFor([], "2027-09")).toBeNull();
  });
});

describe("thresholdsReached and alertToSend", () => {
  it("reaches 80 at exactly 80%, in whole agorot", () => {
    expect(thresholdsReached(63_999, 80_000)).toEqual([]);
    expect(thresholdsReached(64_000, 80_000)).toEqual([80]);
    expect(thresholdsReached(79_999, 80_000)).toEqual([80]);
    expect(thresholdsReached(80_000, 80_000)).toEqual([80, 100]);
    // ₪0.01 budget: 1 agora reaches both.
    expect(thresholdsReached(0, 1)).toEqual([]);
    expect(thresholdsReached(1, 1)).toEqual([80, 100]);
  });

  it("009 AC-2.3 a jump past both thresholds sends only the 100% alert", () => {
    expect(alertToSend(thresholdsReached(90_000, 80_000))).toBe(100);
    expect(alertToSend([80, 100])).toBe(100);
    expect(alertToSend([100])).toBe(100);
    expect(alertToSend([80])).toBe(80);
    expect(alertToSend([])).toBeNull();
  });
});

describe("budgetPercent and budgetTone", () => {
  it("009 AC-4.3 the tone is warning from 80% and over above 100%", () => {
    // ₪800 budget at 79.99%, 80%, 100% and 100.01%.
    expect(budgetTone(63_992, 80_000)).toBe("normal");
    expect(budgetPercent(63_992, 80_000)).toBe(79);
    expect(budgetTone(64_000, 80_000)).toBe("warning");
    expect(budgetPercent(64_000, 80_000)).toBe(80);
    expect(budgetTone(80_000, 80_000)).toBe("warning");
    expect(budgetPercent(80_000, 80_000)).toBe(100);
    expect(budgetTone(80_008, 80_000)).toBe("over");
    expect(budgetPercent(80_008, 80_000)).toBe(100);
  });

  it("rounds the percentage down and goes past 100", () => {
    expect(budgetPercent(0, 80_000)).toBe(0);
    expect(budgetPercent(81_000, 80_000)).toBe(101);
    expect(budgetPercent(240_000, 80_000)).toBe(300);
  });

  it("refuses a budget that isn't a whole number of agorot above 0", () => {
    expect(() => budgetPercent(1, 0)).toThrow();
    expect(() => budgetTone(1, -5)).toThrow();
    expect(() => thresholdsReached(1, 1.5)).toThrow();
  });
});

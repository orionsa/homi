import { describe, expect, it } from "vitest";

import { summarizeMonth, type BillPart, type RealPart } from "./summarizeMonth";

const ORDER = ["housing", "bills", "supermarket", "food_out", "car"];

describe("summarizeMonth", () => {
  it("matches the worked example", () => {
    const summary = summarizeMonth({
      income: 1_000_000,
      real: [
        { categoryId: "supermarket", isMust: true, amount: 120_000 },
        { categoryId: "food_out", isMust: false, amount: 30_000 },
      ],
      billParts: [
        { categoryId: "housing", isMust: true, amount: 400_000, kind: "expected" },
        { categoryId: "bills", isMust: true, amount: 42_000, kind: "estimate" },
      ],
      categoryOrder: ORDER,
    });
    expect(summary).toEqual({
      income: 1_000_000,
      expenses: 592_000,
      left: 408_000,
      expected: 400_000,
      estimated: 42_000,
      includesEstimates: true,
      categories: [
        { categoryId: "housing", total: 400_000, notYetReal: 400_000 },
        { categoryId: "supermarket", total: 120_000, notYetReal: 0 },
        { categoryId: "bills", total: 42_000, notYetReal: 42_000 },
        { categoryId: "food_out", total: 30_000, notYetReal: 0 },
      ],
      must: 562_000,
      niceToHave: 30_000,
    });
  });

  it("003 AC-2.4 categories add up to the expenses, largest first, ties in order", () => {
    const real: RealPart[] = [
      { categoryId: "car", isMust: true, amount: 5_000 },
      { categoryId: "bills", isMust: true, amount: 5_000 },
      { categoryId: "supermarket", isMust: true, amount: 3_000 },
      { categoryId: "supermarket", isMust: false, amount: 4_001 },
      { categoryId: "food_out", isMust: false, amount: 0 }, // fully refunded
      { categoryId: "unknown", isMust: true, amount: 5_000 },
    ];
    const billParts: BillPart[] = [
      { categoryId: "housing", isMust: true, amount: 5_000, kind: "expected" },
      { categoryId: "car", isMust: true, amount: 1, kind: "estimate" },
    ];
    const summary = summarizeMonth({ income: 0, real, billParts, categoryOrder: ORDER });
    expect(
      summary.categories.map((category) => [
        category.categoryId,
        category.total,
        category.notYetReal,
      ]),
    ).toEqual([
      ["supermarket", 7_001, 0],
      ["car", 5_001, 1], // an estimate counts in its category
      ["housing", 5_000, 5_000], // ties: the house's order, then categories it doesn't list
      ["bills", 5_000, 0],
      ["unknown", 5_000, 0],
    ]);
    const categoriesTotal = summary.categories.reduce((sum, category) => sum + category.total, 0);
    expect(categoriesTotal).toBe(summary.expenses);
  });

  it("003 AC-2.5 must and nice-to-have add up to the expenses", () => {
    const cases: { real: RealPart[]; billParts: BillPart[] }[] = [
      { real: [], billParts: [] },
      { real: [{ categoryId: "car", isMust: false, amount: 1 }], billParts: [] },
      {
        real: [
          { categoryId: "car", isMust: true, amount: 999_999_999 },
          { categoryId: "car", isMust: false, amount: 999_999_999 },
        ],
        billParts: [{ categoryId: "bills", isMust: false, amount: 7, kind: "estimate" }],
      },
    ];
    for (const { real, billParts } of cases) {
      const summary = summarizeMonth({ income: 0, real, billParts, categoryOrder: ORDER });
      expect(summary.must + summary.niceToHave).toBe(summary.expenses);
      expect(summary.estimated + summary.expected).toBe(
        billParts.reduce((sum, part) => sum + part.amount, 0),
      );
      // With no income, what's left is the expenses with a minus sign.
      expect(summary.left + summary.expenses).toBe(0);
    }
  });

  it("keeps a negative what's left, and marks the month only while bills are open", () => {
    const summary = summarizeMonth({
      income: 0,
      real: [{ categoryId: "car", isMust: true, amount: 32_000 }],
      billParts: [],
      categoryOrder: ORDER,
    });
    expect(summary.left).toBe(-32_000);
    expect(summary.includesEstimates).toBe(false);

    // A bill part of ₪0.00 (one agora split over two months) still marks the month.
    const withBill = summarizeMonth({
      income: 0,
      real: [],
      billParts: [{ categoryId: "bills", isMust: true, amount: 0, kind: "estimate" }],
      categoryOrder: ORDER,
    });
    expect(withBill.includesEstimates).toBe(true);
    expect(withBill.categories).toEqual([]);
  });

  it("refuses fractions and negative amounts", () => {
    const bad = (amount: number) => () =>
      summarizeMonth({
        income: 0,
        real: [{ categoryId: "car", isMust: true, amount }],
        billParts: [],
        categoryOrder: ORDER,
      });
    expect(bad(1.5)).toThrow(RangeError);
    expect(bad(-1)).toThrow(RangeError);
    expect(() =>
      summarizeMonth({ income: -1, real: [], billParts: [], categoryOrder: ORDER }),
    ).toThrow(RangeError);
  });
});

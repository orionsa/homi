import { describe, expect, it } from "vitest";

import { billsByCategory, type BillCost } from "./billsByCategory";

const bill = (change: Partial<BillCost>): BillCost => ({
  categoryId: "housing",
  amount: 10000,
  frequency: "monthly",
  isFixed: true,
  nextDueOn: "2027-02-01",
  ...change,
});

describe("recurring bills per month, by category", () => {
  it("2027-01-02 a payment for 2 months or a year counts as its part per month", () => {
    expect(
      billsByCategory([
        bill({ categoryId: "housing", amount: 420000 }),
        bill({ categoryId: "bills", amount: 84000, frequency: "bimonthly" }),
        bill({ categoryId: "car", amount: 360000, frequency: "yearly" }),
      ]),
    ).toEqual([
      { categoryId: "housing", total: 420000, notYetReal: 0 },
      { categoryId: "bills", total: 42000, notYetReal: 0 },
      { categoryId: "car", total: 30000, notYetReal: 0 },
    ]);
  });

  it("2027-01-02 a category adds its bills up, and only the variable ones are estimated", () => {
    expect(
      billsByCategory([
        bill({ categoryId: "bills", amount: 5000 }),
        bill({ categoryId: "bills", amount: 84000, frequency: "bimonthly", isFixed: false }),
      ]),
    ).toEqual([{ categoryId: "bills", total: 47000, notYetReal: 42000 }]);
  });

  it("2027-01-02 a bill that has ended doesn't count, and parts round down to the agora", () => {
    expect(
      billsByCategory([
        bill({ categoryId: "loans", nextDueOn: null }),
        bill({ categoryId: "car", amount: 10001, frequency: "bimonthly" }),
      ]),
    ).toEqual([{ categoryId: "car", total: 5000, notYetReal: 0 }]);
  });
});

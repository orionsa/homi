import { describe, expect, it } from "vitest";

import { billPeriods, type Bill, type BillVersion, type StoredPeriod } from "./billPeriods";
import { upcomingLarge, type UpcomingBill } from "./upcoming";

// Today is 2027-03-05; the current month is March, so April–June are upcoming.
const TODAY = "2027-03-05";
const CURRENT = "2027-03";

const version: BillVersion = {
  effectiveFrom: "2026-01",
  amount: 120_000,
  categoryId: "bills",
  isMust: true,
  payerId: "adult-a",
  paymentMethod: null,
};

const skipped = (dueMonth: string): StoredPeriod => ({
  dueMonth,
  status: "expected",
  skipped: true,
  expenseId: null,
  paidMonths: null,
  amount: null,
  categoryId: null,
  isMust: null,
  payerId: null,
  paymentMethod: null,
});

function upcomingBill(
  name: string,
  overrides: Partial<Bill>,
  stored: StoredPeriod[] = [],
): UpcomingBill {
  const bill: Bill = {
    frequency: "yearly",
    counting: "paid_month",
    spreadSide: null,
    isFixed: true,
    firstDueOn: "2026-05-10",
    endsOn: null,
    resumesOn: null,
    ...overrides,
  };
  return {
    billId: name.toLowerCase(),
    name,
    frequency: bill.frequency,
    periods: billPeriods(bill, [version], stored, "2027-06", TODAY),
  };
}

describe("upcomingLarge", () => {
  it("009 AC-6.1 upcoming lists yearly and every-2-months payments in the next 3 months, soonest first", () => {
    const bills = [
      // Yearly, due May: listed.
      upcomingBill("Insurance", { frequency: "yearly", firstDueOn: "2026-05-10" }),
      // Every 2 months from January: due March (this month, not upcoming) and May.
      upcomingBill("Water", { frequency: "bimonthly", firstDueOn: "2027-01-20", isFixed: false }),
      // Every 2 months from February: due April and June.
      upcomingBill("Arnona", { frequency: "bimonthly", firstDueOn: "2027-02-15" }),
      // Yearly, due July: four months away, not listed.
      upcomingBill("Car licence", { frequency: "yearly", firstDueOn: "2026-07-01" }),
      // Monthly bills are never listed.
      upcomingBill("Mortgage", { frequency: "monthly", firstDueOn: "2026-01-01" }),
    ];
    expect(upcomingLarge(bills, CURRENT)).toEqual([
      { billId: "arnona", name: "Arnona", dueMonth: "2027-04", amount: 120_000, estimate: false },
      {
        billId: "insurance",
        name: "Insurance",
        dueMonth: "2027-05",
        amount: 120_000,
        estimate: false,
      },
      { billId: "water", name: "Water", dueMonth: "2027-05", amount: 120_000, estimate: true },
      { billId: "arnona", name: "Arnona", dueMonth: "2027-06", amount: 120_000, estimate: false },
    ]);
  });

  it("009 AC-6.2 an ended bill or a skipped payment isn't listed", () => {
    const bills = [
      // Ends in April, before its May payment.
      upcomingBill("Insurance", {
        frequency: "yearly",
        firstDueOn: "2026-05-10",
        endsOn: "2027-04-30",
      }),
      // April's payment skipped; June's still listed.
      upcomingBill("Arnona", { frequency: "bimonthly", firstDueOn: "2027-02-15" }, [
        skipped("2027-04"),
      ]),
    ];
    expect(upcomingLarge(bills, CURRENT)).toEqual([
      { billId: "arnona", name: "Arnona", dueMonth: "2027-06", amount: 120_000, estimate: false },
    ]);
  });
});

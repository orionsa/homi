import { describe, expect, it } from "vitest";

import { addMonths, monthsBetween } from "@/lib/months";

import {
  billPeriods,
  coveredMonths,
  FREQUENCY_MONTHS,
  type Bill,
  type BillVersion,
  type Counting,
  type Frequency,
  type SpreadSide,
  type StoredPeriod,
} from "./billPeriods";

const version = (overrides: Partial<BillVersion> = {}): BillVersion => ({
  effectiveFrom: "2027-01",
  amount: 84_000,
  categoryId: "bills",
  isMust: true,
  payerId: "adult-a",
  paymentMethod: "credit_card",
  ...overrides,
});

const bill = (overrides: Partial<Bill> = {}): Bill => ({
  frequency: "monthly",
  counting: "paid_month",
  spreadSide: null,
  isFixed: true,
  firstDueOn: "2027-01-10",
  endsOn: null,
  resumesOn: null,
  ...overrides,
});

const stored = (overrides: Partial<StoredPeriod> & { dueMonth: string }): StoredPeriod => ({
  status: "expected",
  skipped: false,
  expenseId: null,
  paidMonths: null,
  amount: null,
  categoryId: null,
  isMust: null,
  payerId: null,
  paymentMethod: null,
  ...overrides,
});

/** What counts in each month, over all payments, as "month: amount kind". */
function countedByMonth(periods: ReturnType<typeof billPeriods>): Record<string, number> {
  const result: Record<string, number> = {};
  for (const period of periods) {
    for (const { month, amount } of period.counted) result[month] = (result[month] ?? 0) + amount;
  }
  return result;
}

describe("billPeriods", () => {
  it("003 AC-3.2 a payment on the 31st falls on each month's last day", () => {
    const periods = billPeriods(
      bill({ firstDueOn: "2027-01-31" }),
      [version()],
      [],
      "2028-03",
      "2027-01-01",
    );
    expect(periods.map((period) => period.dueOn)).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
      "2027-06-30",
      "2027-07-31",
      "2027-08-31",
      "2027-09-30",
      "2027-10-31",
      "2027-11-30",
      "2027-12-31",
      "2028-01-31",
      "2028-02-29",
      "2028-03-31",
    ]);
  });

  it("003 AC-3.2 a fixed bill counts as expected in its month from the 1st, at its current amount", () => {
    const mortgage = bill({ firstDueOn: "2027-01-10" });
    const onFirst = billPeriods(
      mortgage,
      [version({ amount: 400_000 })],
      [],
      "2027-02",
      "2027-02-01",
    );
    const february = onFirst.find((period) => period.dueMonth === "2027-02");
    expect(february).toMatchObject({
      kind: "expected",
      status: "open",
      waiting: false, // due on the 10th
      counted: [{ month: "2027-02", amount: 400_000 }],
    });
    // Not yet in a month that hasn't begun.
    const january = billPeriods(mortgage, [version()], [], "2027-02", "2027-01-31");
    expect(countedByMonth(january)).toEqual({ "2027-01": 84_000 });
  });

  it("003 AC-3.4 a spread bill covers the months before or from its payment month", () => {
    const before = bill({ frequency: "bimonthly", counting: "spread", spreadSide: "before" });
    const from = bill({ frequency: "bimonthly", counting: "spread", spreadSide: "from_payment" });
    const march = { counting: "spread" as const };
    expect(coveredMonths({ ...march, spreadSide: "before" }, "2027-03", 2)).toEqual([
      "2027-01",
      "2027-02",
    ]);
    expect(coveredMonths({ ...march, spreadSide: "from_payment" }, "2027-03", 2)).toEqual([
      "2027-03",
      "2027-04",
    ]);
    expect(
      billPeriods(
        { ...before, firstDueOn: "2027-03-15" },
        [version({ effectiveFrom: "2027-03" })],
        [],
        "2027-03",
        "2027-12-31",
      )[0]?.months,
    ).toEqual(["2027-01", "2027-02"]);
    expect(
      billPeriods(
        { ...from, firstDueOn: "2027-03-15" },
        [version({ effectiveFrom: "2027-03" })],
        [],
        "2027-03",
        "2027-12-31",
      )[0]?.months,
    ).toEqual(["2027-03", "2027-04"]);
    // Yearly spread covers twelve months, and the parts add up to the payment.
    const yearly = billPeriods(
      bill({
        frequency: "yearly",
        counting: "spread",
        spreadSide: "before",
        firstDueOn: "2028-01-05",
      }),
      [version({ effectiveFrom: "2028-01", amount: 120_001 })],
      [],
      "2028-01",
      "2028-12-31",
    );
    expect(yearly[0]?.months).toEqual(
      Array.from({ length: 12 }, (_, i) => addMonths("2027-01", i)),
    );
    expect(yearly[0]?.counted.reduce((sum, part) => sum + part.amount, 0)).toBe(120_001);
    expect(yearly[0]?.counted[0]).toEqual({ month: "2027-01", amount: 10_001 });
  });

  it("matches the worked example (electricity, every 2 months, spread before)", () => {
    const electricity = bill({
      frequency: "bimonthly",
      counting: "spread",
      spreadSide: "before",
      isFixed: false,
      firstDueOn: "2027-03-15",
    });
    const versions = [version({ effectiveFrom: "2027-03", amount: 84_000 })];
    const onTenthFeb = billPeriods(electricity, versions, [], "2028-02", "2027-02-10");
    expect(countedByMonth(onTenthFeb)).toEqual({ "2027-01": 42_000, "2027-02": 42_000 });
    expect(onTenthFeb[0]).toMatchObject({ dueMonth: "2027-03", kind: "estimate", waiting: false });
    const onFifteenthMarch = billPeriods(electricity, versions, [], "2028-03", "2027-03-15");
    expect(onFifteenthMarch[0]?.waiting).toBe(true);
    expect(countedByMonth(onFifteenthMarch)).toEqual({
      "2027-01": 42_000,
      "2027-02": 42_000,
      "2027-03": 42_000,
    });
  });

  it("003 AC-3.5 a variable bill's unpaid months are estimates of its current amount", () => {
    const water = bill({ isFixed: false, firstDueOn: "2027-01-20" });
    const versions = [version(), version({ effectiveFrom: "2027-03", amount: 90_000 })];
    const periods = billPeriods(water, versions, [], "2027-04", "2027-04-30");
    expect(periods.every((period) => period.kind === "estimate")).toBe(true);
    expect(countedByMonth(periods)).toEqual({
      "2027-01": 84_000,
      "2027-02": 84_000,
      "2027-03": 90_000,
      "2027-04": 90_000,
    });
  });

  it("003 AC-3.6 a period waits from its due date until confirmed, however long", () => {
    const gym = bill({ firstDueOn: "2027-01-10" });
    const periods = billPeriods(
      gym,
      [version()],
      [
        stored({
          dueMonth: "2027-02",
          status: "confirmed",
          expenseId: "e1",
          paidMonths: ["2027-02"],
        }),
        stored({ dueMonth: "2027-03", skipped: true }),
      ],
      "2027-07",
      "2027-06-10",
    );
    const waiting = periods.filter((period) => period.waiting).map((period) => period.dueMonth);
    // January still waits five months later; February is paid, March skipped,
    // June waits from its due date, July isn't due yet.
    expect(waiting).toEqual(["2027-01", "2027-04", "2027-05", "2027-06"]);
    expect(billPeriods(gym, [version()], [], "2027-06", "2027-06-09").at(-1)?.waiting).toBe(false);
  });

  it("003 AC-3.9 no period after the end date", () => {
    const loan = bill({ firstDueOn: "2027-01-10", endsOn: "2027-04-09" });
    const periods = billPeriods(loan, [version()], [], "2028-01", "2028-01-01");
    expect(periods.map((period) => period.dueMonth)).toEqual(["2027-01", "2027-02", "2027-03"]);
    // Due on the end date itself still counts.
    const onEnd = billPeriods(
      { ...loan, endsOn: "2027-04-10" },
      [version()],
      [],
      "2028-01",
      "2028-01-01",
    );
    expect(onEnd.at(-1)?.dueMonth).toBe("2027-04");
  });

  it("003 AC-3.10 a restored bill starts again from its restore month", () => {
    const restored = bill({ firstDueOn: "2027-01-10", resumesOn: "2027-05" });
    const periods = billPeriods(
      restored,
      [version()],
      [
        stored({
          dueMonth: "2027-02",
          status: "confirmed",
          expenseId: "e1",
          paidMonths: ["2027-02"],
        }),
      ],
      "2027-06",
      "2027-06-15",
    );
    // February was paid before it was deleted and stays; the unpaid months
    // while it was deleted are gone.
    expect(periods.map((period) => [period.dueMonth, period.status])).toEqual([
      ["2027-02", "confirmed"],
      ["2027-05", "open"],
      ["2027-06", "open"],
    ]);
  });

  it("uses 'just this one' changes and the latest version for each payment", () => {
    const periods = billPeriods(
      bill(),
      [version(), version({ effectiveFrom: "2027-03", amount: 17_000, payerId: "admin-a" })],
      [
        stored({
          dueMonth: "2027-02",
          amount: 1,
          categoryId: "other",
          isMust: false,
          paymentMethod: "none",
        }),
        stored({ dueMonth: "2027-04", paymentMethod: "cash" }),
      ],
      "2027-04",
      "2027-04-30",
    );
    expect(
      periods.map((p) => [
        p.dueMonth,
        p.amount,
        p.categoryId,
        p.isMust,
        p.payerId,
        p.paymentMethod,
      ]),
    ).toEqual([
      ["2027-01", 84_000, "bills", true, "adult-a", "credit_card"],
      ["2027-02", 1, "other", false, "adult-a", null],
      ["2027-03", 17_000, "bills", true, "admin-a", "credit_card"],
      ["2027-04", 17_000, "bills", true, "admin-a", "cash"],
    ]);
  });

  it("gives no estimate in a month a paid payment of the same bill already covers", () => {
    // Electricity's March bill came late and covered three months, January
    // to March. The May payment would cover March and April: March is
    // already paid for, so only April gets an estimate.
    const electricity = bill({
      frequency: "bimonthly",
      counting: "spread",
      spreadSide: "before",
      isFixed: false,
      firstDueOn: "2027-03-15",
    });
    const periods = billPeriods(
      electricity,
      [version({ effectiveFrom: "2027-03" })],
      [
        stored({
          dueMonth: "2027-03",
          status: "confirmed",
          expenseId: "e1",
          paidMonths: ["2027-01", "2027-02", "2027-03"],
        }),
      ],
      "2028-03",
      "2027-04-20",
    );
    expect(countedByMonth(periods)).toEqual({ "2027-04": 42_000 });
    expect(periods[0]).toMatchObject({ status: "confirmed", expenseId: "e1", counted: [] });
  });

  it("a fixed bill paid early doesn't hide another month's expected payment", () => {
    // Rent's March payment confirmed on 25 February: its expense counts in
    // February, and February's own payment still counts as expected.
    const rent = bill({ firstDueOn: "2027-01-01" });
    const periods = billPeriods(
      rent,
      [version({ amount: 400_000 })],
      [
        stored({
          dueMonth: "2027-03",
          status: "confirmed",
          expenseId: "e1",
          paidMonths: ["2027-02"],
        }),
      ],
      "2027-03",
      "2027-02-25",
    );
    expect(countedByMonth(periods)).toEqual({ "2027-01": 400_000, "2027-02": 400_000 });
  });

  it("a restored bill counts nothing in the months before it was restored", () => {
    // Every 2 months, spread "before", due in odd months, restored in April:
    // the May payment covers March and April, but only April counts.
    const restored = bill({
      frequency: "bimonthly",
      counting: "spread",
      spreadSide: "before",
      isFixed: false,
      firstDueOn: "2027-01-10",
      resumesOn: "2027-04",
    });
    const periods = billPeriods(restored, [version()], [], "2027-07", "2027-04-15");
    expect(countedByMonth(periods)).toEqual({ "2027-04": 42_000 });
  });

  it("a payment paid before the end date was moved earlier stays in the history", () => {
    const periods = billPeriods(
      bill({ firstDueOn: "2027-01-10", endsOn: "2027-02-28" }),
      [version()],
      [
        stored({
          dueMonth: "2027-04",
          status: "confirmed",
          expenseId: "e4",
          paidMonths: ["2027-04"],
        }),
      ],
      "2027-06",
      "2027-06-01",
    );
    expect(periods.map((period) => [period.dueMonth, period.status])).toEqual([
      ["2027-01", "open"],
      ["2027-02", "open"],
      ["2027-04", "confirmed"],
    ]);
  });

  it("refuses the database's form of a month, which would compare wrongly", () => {
    const cases: [Partial<Bill>, BillVersion[], StoredPeriod[], string, string][] = [
      [{ resumesOn: "2027-05-01" }, [version()], [], "2027-06", "2027-06-01"],
      [{}, [version({ effectiveFrom: "2027-01-01" })], [], "2027-06", "2027-06-01"],
      [{}, [version()], [stored({ dueMonth: "2027-02-01" })], "2027-06", "2027-06-01"],
      [{}, [version()], [], "2027-06-01", "2027-06-01"],
      [{}, [version()], [], "2027-06", "2027-06"],
      [{ endsOn: "2027-06" }, [version()], [], "2027-06", "2027-06-01"],
    ];
    for (const [overrides, versions, rows, upTo, today] of cases) {
      expect(() => billPeriods(bill(overrides), versions, rows, upTo, today)).toThrow(RangeError);
    }
  });

  it("a past first date makes the past payments exist at once, counting and waiting", () => {
    const periods = billPeriods(
      bill({ firstDueOn: "2027-01-10" }),
      [version()],
      [],
      "2027-04",
      "2027-04-01",
    );
    expect(periods.filter((period) => period.waiting)).toHaveLength(3);
    expect(Object.keys(countedByMonth(periods))).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
      "2027-04",
    ]);
  });

  it("every frequency, counting and spread side: parts add up and cover the right number of months", () => {
    const shapes: [Frequency, Counting, SpreadSide | null][] = [];
    for (const frequency of ["monthly", "bimonthly", "yearly"] as const) {
      shapes.push([frequency, "paid_month", null]);
      shapes.push([frequency, "spread", "before"]);
      shapes.push([frequency, "spread", "from_payment"]);
    }
    for (const [frequency, counting, spreadSide] of shapes) {
      for (const firstDueOn of ["2027-01-01", "2027-01-29", "2027-01-31", "2027-12-15"]) {
        const periods = billPeriods(
          bill({ frequency, counting, spreadSide, firstDueOn, isFixed: false }),
          [version({ effectiveFrom: firstDueOn.slice(0, 7), amount: 100_003 })],
          [],
          "2031-12",
          "2040-01-01", // far ahead: every month has begun
        );
        const step = FREQUENCY_MONTHS[frequency];
        const label = `${frequency} ${counting} ${spreadSide} ${firstDueOn}`;
        expect(periods.length, label).toBeGreaterThan(0);
        periods.forEach((period, index) => {
          if (index > 0) {
            expect(monthsBetween(periods[index - 1]!.dueMonth, period.dueMonth), label).toBe(step);
          }
          expect(period.months.length, label).toBe(counting === "paid_month" ? 1 : step);
          expect(
            period.counted.reduce((sum, part) => sum + part.amount, 0),
            label,
          ).toBe(100_003);
          expect(period.dueOn.slice(0, 7), label).toBe(period.dueMonth);
        });
      }
    }
  });

  it("refuses a spread bill without a side, and a bill without a version", () => {
    expect(() =>
      billPeriods(bill({ counting: "spread" }), [version()], [], "2027-03", "2027-03-01"),
    ).toThrow(RangeError);
    expect(() =>
      billPeriods(bill({ spreadSide: "before" }), [version()], [], "2027-03", "2027-03-01"),
    ).toThrow(RangeError);
    expect(() =>
      billPeriods(bill(), [version({ effectiveFrom: "2027-02" })], [], "2027-03", "2027-03-01"),
    ).toThrow(RangeError);
  });
});

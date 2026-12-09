import { addMonths, isDay, isMonth, lastDayOf, monthOf, type Day, type Month } from "@/lib/months";

import { splitOverMonths } from "./splitOverMonths";

/**
 * A recurring bill's periods, worked out from the bill (spec 003, research R5
 * and R7; AC-3.2, 3.4, 3.5, 3.6, 3.9, 3.10).
 *
 * Bills aren't created ahead of time: Homi works out every payment of a bill
 * from what the bill says, whenever a screen needs it. Only a payment that
 * differs from the bill has a row of its own: one that was paid, changed
 * "just this one", or skipped.
 *
 * The rules, in plain words:
 *
 * 1. **When it's due.** The first payment is on the first payment date. The
 *    next ones come every 1, 2 or 12 months (monthly, every 2 months,
 *    yearly), on the same day of the month, or on the month's last day when
 *    that day doesn't exist: a bill first paid on 31 January is due on
 *    28 February (29 in a leap year), 31 March, 30 April, …
 * 2. **Which months it counts in.**
 *    - "In the month paid": the month it's due.
 *    - "Spread", "before": the months before the month it's due, as many as
 *      it covers (2 for every 2 months, 12 for yearly). Electricity due in
 *      March covers January and February.
 *    - "Spread", "from the payment month": the month it's due and the ones
 *      after it. Due in March: March and April.
 * 3. **How much.** The bill's amount from the latest change that applies
 *    ("from now on" changes start at a due month), unless this one payment
 *    was changed "just this one". The amount is per payment; spread, it's
 *    split over its months with `splitOverMonths` (₪840.00 every 2 months is
 *    ₪420.00 a month).
 * 4. **Expected or estimate.** Until an adult confirms a payment, its parts
 *    count in each of its months once that month has begun: "expected" for a
 *    fixed bill, "estimate" for a variable one. For a variable bill, a month
 *    already covered by a paid payment of the same bill gets no estimate from
 *    another payment (a late or combined real bill).
 * 5. **Waiting.** From its due date on, an unconfirmed payment waits for an
 *    adult on "Bills waiting for you", however many months pass.
 * 6. **Paid or skipped.** A paid payment counts through its expense, not
 *    here. A skipped one counts nowhere and doesn't wait.
 * 7. **Ending and restoring.** No payment is due after the end date. A bill
 *    restored after being deleted starts again from the month it was
 *    restored: unpaid payments due before that month are gone, and nothing
 *    counts in the months before it; paid ones stay.
 *
 * Worked example: electricity, every 2 months, variable, spread "before",
 * ₪840.00, first due 15 March 2027. On 10 February 2027 the March payment
 * isn't due yet, but it covers January and February, which have begun: each
 * counts a ₪420.00 estimate. On 15 March it starts waiting. The May payment
 * covers March and April; March counts ₪420.00 from 1 March.
 */

export type Frequency = "monthly" | "bimonthly" | "yearly";
export type Counting = "paid_month" | "spread";
export type SpreadSide = "before" | "from_payment";
export type PaymentMethod = "credit_card" | "cash" | "bank_transfer" | "other";

/** How many months a payment of each frequency covers, and the step between payments. */
export const FREQUENCY_MONTHS: Record<Frequency, number> = {
  monthly: 1,
  bimonthly: 2,
  yearly: 12,
};

export type Bill = {
  frequency: Frequency;
  counting: Counting;
  /** Set exactly when `counting` is "spread". */
  spreadSide: SpreadSide | null;
  isFixed: boolean;
  firstDueOn: Day;
  endsOn: Day | null;
  /** Set when the bill was restored: no unpaid payment due before this month. */
  resumesOn: Month | null;
};

/** The bill's settings from a due month on ("from now on"). */
export type BillVersion = {
  effectiveFrom: Month;
  amount: number;
  categoryId: string;
  isMust: boolean;
  payerId: string;
  paymentMethod: PaymentMethod | null;
};

/**
 * A payment that differs from the bill (a `recurring_periods` row). A paid
 * payment whose expense was deleted goes back to waiting: the caller passes
 * it with `status: "expected"` (research R10).
 */
export type StoredPeriod = {
  dueMonth: Month;
  status: "expected" | "confirmed";
  /** The row is soft-deleted: this payment was skipped. */
  skipped: boolean;
  expenseId: string | null;
  /** For a paid payment: the months its expense counts in. */
  paidMonths: readonly Month[] | null;
  amount: number | null;
  categoryId: string | null;
  isMust: boolean | null;
  payerId: string | null;
  /** "none" means "no method this time"; null means the bill's. */
  paymentMethod: PaymentMethod | "none" | null;
};

export type BillPeriod = {
  dueMonth: Month;
  dueOn: Day;
  /** The months this payment counts in, in order (for a paid one: its expense's). */
  months: Month[];
  /** The payment's amount, per payment. */
  amount: number;
  categoryId: string;
  isMust: boolean;
  payerId: string;
  paymentMethod: PaymentMethod | null;
  kind: "expected" | "estimate";
  status: "open" | "confirmed" | "skipped";
  /** Due and not confirmed (or skipped): shown on "Bills waiting for you". */
  waiting: boolean;
  expenseId: string | null;
  /** What counts now, month by month: only an open payment's begun months. */
  counted: { month: Month; amount: number }[];
};

/**
 * Every payment of a bill due up to `upTo` (a month), worked out on `today`
 * (in the house's calendar). To find everything that counts in a month M,
 * ask up to M plus 12 months: a payment spread "before" counts in months
 * ahead of its due month.
 */
export function billPeriods(
  bill: Bill,
  versions: readonly BillVersion[],
  storedPeriods: readonly StoredPeriod[],
  upTo: Month,
  today: Day,
): BillPeriod[] {
  if ((bill.counting === "spread") !== (bill.spreadSide !== null)) {
    throw new RangeError("A spread bill needs a spread side, and only a spread bill has one");
  }
  checkShapes(bill, versions, storedPeriods, upTo, today);
  const step = FREQUENCY_MONTHS[bill.frequency];
  const firstDueMonth = monthOf(bill.firstDueOn);
  const dayOfMonth = Number(bill.firstDueOn.slice(8, 10));
  const thisMonth = monthOf(today);
  const stored = new Map(storedPeriods.map((period) => [period.dueMonth, period]));
  const sortedVersions = [...versions].sort((a, b) =>
    a.effectiveFrom.localeCompare(b.effectiveFrom),
  );

  const periods: BillPeriod[] = [];
  for (let dueMonth = firstDueMonth; dueMonth <= upTo; dueMonth = addMonths(dueMonth, step)) {
    const dueOn = dayIn(dueMonth, dayOfMonth);
    const row = stored.get(dueMonth);
    // Rule 7: nothing due after the end date, except a payment already paid
    // before the end date was set (it stays in the bill's history).
    const pastEnd = bill.endsOn !== null && dueOn > bill.endsOn;
    if (pastEnd && !(row?.status === "confirmed" && !row.skipped)) continue;

    const status: BillPeriod["status"] = row?.skipped
      ? "skipped"
      : row?.status === "confirmed"
        ? "confirmed"
        : "open";
    // A restored bill: unpaid payments from before it was restored are gone.
    if (bill.resumesOn !== null && dueMonth < bill.resumesOn && status !== "confirmed") continue;

    const version = versionFor(sortedVersions, dueMonth);
    const months =
      status === "confirmed" && row?.paidMonths
        ? [...row.paidMonths]
        : coveredMonths(bill, dueMonth, step);
    const paymentMethod =
      row?.paymentMethod === "none" ? null : (row?.paymentMethod ?? version.paymentMethod);

    periods.push({
      dueMonth,
      dueOn,
      months,
      amount: row?.amount ?? version.amount,
      categoryId: row?.categoryId ?? version.categoryId,
      isMust: row?.isMust ?? version.isMust,
      payerId: row?.payerId ?? version.payerId,
      paymentMethod,
      kind: bill.isFixed ? "expected" : "estimate",
      status,
      waiting: status === "open" && dueOn <= today,
      expenseId: status === "confirmed" ? (row?.expenseId ?? null) : null,
      counted: [],
    });
  }

  // Rule 4: an open payment counts in its begun months. For a variable bill,
  // a month a paid payment of the same bill already covers gets no estimate
  // (a late or combined real bill replaces the estimates of every month it
  // covers, AC-3.7). A fixed bill's months are never taken over this way: a
  // payment confirmed early, dated in another month, mustn't hide that
  // month's own expected payment. A restored bill counts nothing in months
  // before it was restored.
  const paidMonths = bill.isFixed
    ? new Set<Month>()
    : new Set(
        periods
          .filter((period) => period.status === "confirmed")
          .flatMap((period) => period.months),
      );
  for (const period of periods) {
    if (period.status !== "open") continue;
    const parts = splitOverMonths(period.amount, period.months.length);
    period.counted = period.months
      .map((month, index) => ({ month, amount: parts[index] ?? 0 }))
      .filter(
        ({ month }) =>
          month <= thisMonth &&
          !paidMonths.has(month) &&
          (bill.resumesOn === null || month >= bill.resumesOn),
      );
  }
  return periods;
}

/** Rule 2: the months a payment due in `dueMonth` counts in. */
export function coveredMonths(
  bill: Pick<Bill, "counting" | "spreadSide">,
  dueMonth: Month,
  step: number,
): Month[] {
  if (bill.counting === "paid_month") return [dueMonth];
  const first = bill.spreadSide === "before" ? addMonths(dueMonth, -step) : dueMonth;
  return Array.from({ length: step }, (_, index) => addMonths(first, index));
}

/**
 * Months here are "YYYY-MM" and days "YYYY-MM-DD" (src/lib/months.ts). The
 * database stores a month as its first day ("2027-05-01"); passing that by
 * mistake would compare wrongly without an error, so it's refused.
 */
function checkShapes(
  bill: Bill,
  versions: readonly BillVersion[],
  storedPeriods: readonly StoredPeriod[],
  upTo: Month,
  today: Day,
): void {
  const months = [
    upTo,
    ...(bill.resumesOn === null ? [] : [bill.resumesOn]),
    ...versions.map((version) => version.effectiveFrom),
    ...storedPeriods.flatMap((period) => [period.dueMonth, ...(period.paidMonths ?? [])]),
  ];
  const days = [bill.firstDueOn, today, ...(bill.endsOn === null ? [] : [bill.endsOn])];
  const badMonth = months.find((month) => !isMonth(month));
  if (badMonth !== undefined) throw new RangeError(`Not a month ("YYYY-MM"): ${badMonth}`);
  const badDay = days.find((day) => !isDay(day));
  if (badDay !== undefined) throw new RangeError(`Not a day ("YYYY-MM-DD"): ${badDay}`);
}

/** Rule 1: the day `dayOfMonth` in `month`, or the month's last day when it's shorter. */
function dayIn(month: Month, dayOfMonth: number): Day {
  const last = lastDayOf(month);
  const lastDay = Number(last.slice(8, 10));
  return dayOfMonth >= lastDay ? last : `${month}-${String(dayOfMonth).padStart(2, "0")}`;
}

/** Rule 3: the latest version starting on or before the due month. */
function versionFor(sortedVersions: readonly BillVersion[], dueMonth: Month): BillVersion {
  let found: BillVersion | undefined;
  for (const version of sortedVersions) {
    if (version.effectiveFrom <= dueMonth) found = version;
  }
  if (!found) throw new RangeError(`The bill has no version for ${dueMonth}`);
  return found;
}

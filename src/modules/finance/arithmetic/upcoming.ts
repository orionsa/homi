import { addMonths, type Month } from "@/lib/months";

import type { BillPeriod, Frequency } from "./billPeriods";

/**
 * Upcoming large expenses (spec 009, AC-6.1–6.3; research R9): every
 * payment of a yearly or every-2-months bill due in the 3 months after the
 * current one that isn't confirmed or skipped, soonest first, then by name.
 * Monthly bills are never listed.
 *
 * The bill-periods rule already leaves out payments after a bill's end
 * (AC-6.2) and knows which payments were skipped.
 */

/** How many months after the current one count as "upcoming". */
export const UPCOMING_MONTHS = 3;

export type UpcomingBill = {
  billId: string;
  name: string;
  frequency: Frequency;
  periods: readonly BillPeriod[];
};

export type UpcomingPayment = {
  billId: string;
  name: string;
  dueMonth: Month;
  /** Per payment, in agorot: "about" when `estimate`. */
  amount: number;
  estimate: boolean;
};

export function upcomingLarge(
  bills: readonly UpcomingBill[],
  currentMonth: Month,
): UpcomingPayment[] {
  const first = addMonths(currentMonth, 1);
  const last = addMonths(currentMonth, UPCOMING_MONTHS);
  const payments: UpcomingPayment[] = [];
  for (const bill of bills) {
    if (bill.frequency === "monthly") continue;
    for (const period of bill.periods) {
      if (period.status !== "open") continue;
      if (period.dueMonth < first || period.dueMonth > last) continue;
      payments.push({
        billId: bill.billId,
        name: bill.name,
        dueMonth: period.dueMonth,
        amount: period.amount,
        estimate: period.kind === "estimate",
      });
    }
  }
  return payments.sort(
    (a, b) => a.dueMonth.localeCompare(b.dueMonth) || a.name.localeCompare(b.name),
  );
}

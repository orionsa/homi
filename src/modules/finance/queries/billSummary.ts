import type { Day, Month } from "@/lib/months";
import { addMonths, monthOf } from "@/lib/months";
import type { MemberLabel } from "@/modules/identity";

import {
  FREQUENCY_MONTHS,
  type BillPeriod,
  type Counting,
  type Frequency,
  type PaymentMethod,
  type SpreadSide,
} from "../arithmetic/billPeriods";
import { periodsOf, type LoadedBill } from "./loadBills";

/** A bill as lists and its page show it (spec 003, AC-3.11). */
export type BillSummary = {
  id: string;
  name: string;
  frequency: Frequency;
  counting: Counting;
  spreadSide: SpreadSide | null;
  isFixed: boolean;
  firstDueOn: Day;
  endsOn: Day | null;
  /** Per payment: the amount of the next payment (for a variable bill, its latest estimate). */
  amount: number;
  categoryId: string;
  isMust: boolean;
  payerId: string;
  payer: MemberLabel | null;
  paymentMethod: PaymentMethod | null;
  /** The next payment due today or later, or null when the bill has ended. */
  nextDueOn: Day | null;
  nextDueMonth: Month | null;
  /** Payments due and not confirmed yet. */
  waiting: number;
};

/** The months worked out ahead of today for a bill's page and the bills list. */
export function horizon(today: Day): Month {
  return addMonths(monthOf(today), 24);
}

/** A loaded bill as lists show it, on the house's today. */
export function summarize(
  loaded: LoadedBill,
  today: Day,
  labels: Map<string, MemberLabel>,
  periods: BillPeriod[] = periodsOf(loaded, horizon(today), today),
): BillSummary {
  const upcoming = periods.find((period) => period.status === "open" && period.dueOn >= today);
  // The payment that sets "the amount now": the next one, else the last.
  const shown = upcoming ?? periods.at(-1);
  const latest = [...loaded.versions]
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
    .at(-1)!;
  const source = shown ?? {
    amount: latest.amount,
    categoryId: latest.categoryId,
    isMust: latest.isMust,
    payerId: latest.payerId,
    paymentMethod: latest.paymentMethod,
  };
  return {
    id: loaded.id,
    name: loaded.name,
    frequency: loaded.bill.frequency,
    counting: loaded.bill.counting,
    spreadSide: loaded.bill.spreadSide,
    isFixed: loaded.bill.isFixed,
    firstDueOn: loaded.bill.firstDueOn,
    endsOn: loaded.bill.endsOn,
    amount: source.amount,
    categoryId: source.categoryId,
    isMust: source.isMust,
    payerId: source.payerId,
    payer: labels.get(source.payerId) ?? null,
    paymentMethod: source.paymentMethod,
    nextDueOn: upcoming?.dueOn ?? null,
    nextDueMonth: upcoming?.dueMonth ?? null,
    waiting: periods.filter((period) => period.waiting).length,
  };
}

/** How many months one payment covers: 1, 2 or 12. */
export function stepOf(loaded: LoadedBill): number {
  return FREQUENCY_MONTHS[loaded.bill.frequency];
}

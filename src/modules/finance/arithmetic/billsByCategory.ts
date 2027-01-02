import { FREQUENCY_MONTHS, type Frequency } from "./billPeriods";

/** What the sum needs of a bill. */
export type BillCost = {
  categoryId: string;
  /** Per payment, in agorot. */
  amount: number;
  frequency: Frequency;
  isFixed: boolean;
  /** Null when the bill has ended. */
  nextDueOn: string | null;
};

/** One category's recurring bills per month; the same shape as a month's category total. */
export type BillCategoryTotal = {
  categoryId: string;
  total: number;
  /** The part from bills with a variable amount, which is an estimate. */
  notYetReal: number;
};

/**
 * What the recurring bills cost per month, by category, largest first
 * (finance.md, "Recurring expenses"). Bills are paid every month, every 2
 * months or every year, so each counts as its payment divided by the months
 * it's for, rounded down to the agora as on the bill's form ("₪840 every 2
 * months = ₪420 a month"). Bills that have ended don't count.
 */
export function billsByCategory(bills: readonly BillCost[]): BillCategoryTotal[] {
  const totals = new Map<string, BillCategoryTotal>();
  for (const bill of bills) {
    if (bill.nextDueOn === null) continue;
    const perMonth = Math.floor(bill.amount / FREQUENCY_MONTHS[bill.frequency]);
    const before = totals.get(bill.categoryId);
    totals.set(bill.categoryId, {
      categoryId: bill.categoryId,
      total: (before?.total ?? 0) + perMonth,
      notYetReal: (before?.notYetReal ?? 0) + (bill.isFixed ? 0 : perMonth),
    });
  }
  return [...totals.values()].sort(
    (a, b) => b.total - a.total || a.categoryId.localeCompare(b.categoryId),
  );
}

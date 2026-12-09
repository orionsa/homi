import type { Transaction } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn, type Day, type Month } from "@/lib/months";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import type { BillPeriod } from "../arithmetic/billPeriods";
import { requireMember } from "../current";
import { FinanceError } from "../errors";
import { idSchema, monthSchema } from "../schemas";
import { horizon, stepOf, summarize, type BillSummary } from "./billSummary";
import { loadBills, periodsOf, type LoadedBill } from "./loadBills";

export type BillPeriodView = BillPeriod & { payer: MemberLabel | null };

export type BillDetails = BillSummary & {
  /** Recent payments (the last year) and the next two, oldest first. */
  periods: BillPeriodView[];
};

async function loadOne(tx: Transaction, id: string): Promise<{ loaded: LoadedBill; today: Day }> {
  const { house } = await requireMember(tx);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const [loaded] = await loadBills(tx, house.id, { billId: parsed.data });
  if (!loaded) throw new FinanceError("not-found");
  return { loaded, today: todayIn(house.timeZone) };
}

/**
 * One bill with its recent and next payments (spec 003, AC-3.7, AC-3.8;
 * contracts/routes.md `/money/bills/[id]`). Another house's bill, a deleted
 * one or an unknown id: `not-found`.
 */
export async function getBill(tx: Transaction, id: string): Promise<BillDetails> {
  const { loaded, today } = await loadOne(tx, id);
  const all = periodsOf(loaded, horizon(today), today);
  const yearAgo = addMonths(monthOf(today), -12);
  const recent = all.filter((period) => period.dueOn <= today && period.dueMonth >= yearAgo);
  const next = all.filter((period) => period.dueOn > today).slice(0, 2);
  // Older payments still waiting stay on the page too.
  const olderWaiting = all.filter((period) => period.waiting && period.dueMonth < yearAgo);
  const periods = [...olderWaiting, ...recent, ...next];
  const labels = await getMemberLabels(tx, [
    ...all.map((period) => period.payerId),
    ...loaded.versions.map((version) => version.payerId),
  ]);
  return {
    ...summarize(loaded, today, labels, all),
    periods: periods.map((period) => ({ ...period, payer: labels.get(period.payerId) ?? null })),
  };
}

export type BillPeriodDetails = {
  bill: BillSummary;
  period: BillPeriodView;
  /** How many months one payment covers (1, 2 or 12). */
  step: number;
};

/**
 * One payment of a bill, by its due month (spec 003, AC-3.3, AC-3.7;
 * contracts/routes.md `/money/bills/[id]/[YYYY-MM]`). A month that isn't one
 * of the bill's due months is `not-found`.
 */
export async function getBillPeriod(
  tx: Transaction,
  id: string,
  dueMonth: string,
): Promise<BillPeriodDetails> {
  const month = monthSchema.safeParse(dueMonth);
  if (!month.success) throw new FinanceError("not-found");
  const { loaded, today } = await loadOne(tx, id);
  const upTo: Month = month.data > horizon(today) ? month.data : horizon(today);
  const all = periodsOf(loaded, upTo, today);
  const period = all.find((each) => each.dueMonth === month.data);
  if (!period) throw new FinanceError("not-found");
  const labels = await getMemberLabels(tx, [
    period.payerId,
    ...loaded.versions.map((version) => version.payerId),
  ]);
  return {
    bill: summarize(loaded, today, labels, all),
    period: { ...period, payer: labels.get(period.payerId) ?? null },
    step: stepOf(loaded),
  };
}

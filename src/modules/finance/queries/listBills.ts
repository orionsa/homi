import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { getMemberLabels } from "@/modules/identity";

import { requireMember } from "../current";
import { horizon, summarize, type BillSummary } from "./billSummary";
import { loadBills, periodsOf } from "./loadBills";

/**
 * The house's recurring bills (spec 003, AC-3.11): every bill that isn't
 * deleted, with its amount (a variable bill's latest estimate), how often,
 * the next payment date and whether it's fixed or variable. Bills that have
 * ended come last.
 */
export async function listBills(tx: Transaction): Promise<BillSummary[]> {
  const { house } = await requireMember(tx);
  const today = todayIn(house.timeZone);
  const bills = await loadBills(tx, house.id);
  const periods = bills.map((loaded) => periodsOf(loaded, horizon(today), today));
  const payerIds = periods.flat().map((period) => period.payerId);
  const labels = await getMemberLabels(tx, [
    ...payerIds,
    ...bills.flatMap((loaded) => loaded.versions.map((version) => version.payerId)),
  ]);
  return bills
    .map((loaded, index) => summarize(loaded, today, labels, periods[index]))
    .sort((a, b) => {
      if ((a.nextDueOn === null) !== (b.nextDueOn === null)) return a.nextDueOn === null ? 1 : -1;
      return (a.nextDueOn ?? "").localeCompare(b.nextDueOn ?? "") || a.name.localeCompare(b.name);
    });
}

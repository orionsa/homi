import type { Transaction } from "@/lib/db/transaction";
import { monthOf, todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { FinanceError } from "../errors";
import { loadBills, periodsOf } from "../queries/loadBills";
import { idSchema } from "../schemas";
import { confirmBillPeriod } from "./confirmBillPeriod";

/**
 * "Mark them all as paid" (spec 003, edge case "a bill set up with a first
 * payment date in the past"): confirms every payment of the bill that is
 * waiting, each with its own due date and amount, in one transaction.
 *
 * @returns how many payments were confirmed
 */
export async function confirmPastBillPeriods(tx: Transaction, id: string): Promise<number> {
  const { house } = await requireMember(tx);
  const billId = idSchema.safeParse(id);
  if (!billId.success) throw new FinanceError("not-found");
  const today = todayIn(house.timeZone);
  const [loaded] = await loadBills(tx, house.id, { billId: billId.data });
  if (!loaded) throw new FinanceError("not-found");
  const waiting = periodsOf(loaded, monthOf(today), today).filter((period) => period.waiting);
  for (const period of waiting) {
    await confirmBillPeriod(tx, loaded.id, period.dueMonth, { paidOn: period.dueOn });
  }
  return waiting.length;
}

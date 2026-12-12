import type { Transaction } from "@/lib/db/transaction";
import { monthOf, todayIn, type Day, type Month } from "@/lib/months";

import { requireMember } from "../current";
import { loadBills, periodsOf } from "./loadBills";

export type WaitingBill = {
  billId: string;
  name: string;
  dueMonth: Month;
  dueOn: Day;
  /** The payment's amount: expected (fixed) or estimated (variable). */
  amount: number;
  isFixed: boolean;
};

/**
 * "Bills waiting for you" (spec 003, AC-3.6): every payment whose date has
 * come and that no adult has confirmed yet, however long ago, oldest first.
 * Fixed bills get "Paid", variable ones "Enter amount".
 */
export async function listWaitingBills(tx: Transaction): Promise<WaitingBill[]> {
  const { house } = await requireMember(tx);
  const today = todayIn(house.timeZone);
  const bills = await loadBills(tx, house.id);
  return bills
    .flatMap((loaded) =>
      periodsOf(loaded, monthOf(today), today)
        .filter((period) => period.waiting)
        .map((period) => ({
          billId: loaded.id,
          name: loaded.name,
          dueMonth: period.dueMonth,
          dueOn: period.dueOn,
          amount: period.amount,
          isFixed: loaded.bill.isFixed,
        })),
    )
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.name.localeCompare(b.name));
}

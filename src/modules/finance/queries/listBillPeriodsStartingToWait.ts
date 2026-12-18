import type { Transaction } from "@/lib/db/transaction";
import { monthOf, type Day, type Month } from "@/lib/months";

import { idSchema } from "../schemas";
import { loadBills, periodsOf } from "./loadBills";

export type BillPeriodStartingToWait = {
  billId: string;
  name: string;
  dueMonth: Month;
  /** The payment's amount: expected (fixed) or estimated (variable). */
  amount: number;
  isFixed: boolean;
};

/**
 * The house's bill payments whose payment date is `today` (house days) and
 * that wait for "Paid" or their real amount (spec 008, AC-3.6; research
 * R9): the `finance-bills-waiting` job tells every adult. A payment that
 * started waiting on an earlier day isn't listed, so payments already
 * waiting when notifications arrived send nothing. For a job's system
 * transaction: the house is named, not the caller's.
 */
export async function listBillPeriodsStartingToWait(
  tx: Transaction,
  houseId: string,
  today: Day,
): Promise<BillPeriodStartingToWait[]> {
  const house = idSchema.parse(houseId);
  const bills = await loadBills(tx, house);
  return bills.flatMap((loaded) =>
    periodsOf(loaded, monthOf(today), today)
      .filter((period) => period.waiting && period.dueOn === today)
      .map((period) => ({
        billId: loaded.id,
        name: loaded.name,
        dueMonth: period.dueMonth,
        amount: period.amount,
        isFixed: loaded.bill.isFixed,
      })),
  );
}

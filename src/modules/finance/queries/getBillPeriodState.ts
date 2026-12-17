import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { idSchema, monthSchema } from "../schemas";
import { loadBills, periodsOf } from "./loadBills";

/** One bill payment as it is now, in short (spec 008, contracts/notifications-module.md). */
export type BillPeriodState = {
  billId: string;
  dueMonth: string;
  isFixed: boolean;
  /** Due and not paid or skipped: "Paid" or "Enter amount" still apply. */
  waiting: boolean;
  /** Paid already (confirmed). */
  paid: boolean;
  /** The bill was deleted. */
  deleted: boolean;
};

/**
 * A payment of one of the caller's house's bills as it is now (spec 008,
 * AC-2.7, AC-3.8), by its notification subject `<bill id>:<month>`: whether
 * a "bill waiting" notification's buttons still apply. Null for an unknown
 * or malformed id, or another house's bill.
 */
export async function getBillPeriodState(
  tx: Transaction,
  subjectId: unknown,
): Promise<BillPeriodState | null> {
  if (typeof subjectId !== "string") return null;
  const [rawBill, rawMonth] = subjectId.split(":");
  const billId = idSchema.safeParse(rawBill);
  const month = monthSchema.safeParse(rawMonth);
  if (!billId.success || !month.success) return null;
  const { house } = await requireMember(tx);
  const [loaded] = await loadBills(tx, house.id, { billId: billId.data, includeDeleted: true });
  if (!loaded) return null;
  const today = todayIn(house.timeZone);
  const period = periodsOf(loaded, month.data, today).find((each) => each.dueMonth === month.data);
  return {
    billId: loaded.id,
    dueMonth: month.data,
    isFixed: loaded.bill.isFixed,
    waiting: (period?.waiting ?? false) && loaded.deletedAt === null,
    paid: period?.status === "confirmed",
    deleted: loaded.deletedAt !== null,
  };
}

import type { Transaction } from "@/lib/db/transaction";

import type { BillSummary } from "./billSummary";
import { listBills } from "./listBills";

/**
 * "Choose a new payer" (spec 003, AC-4.8; research R9): bills whose next
 * payment's payer is no longer in the house. They keep counting and can be
 * confirmed; the card lists them until an adult picks a payer "from now
 * on". Bills that have ended aren't listed.
 */
export async function listBillsNeedingPayer(tx: Transaction): Promise<BillSummary[]> {
  const bills = await listBills(tx);
  return bills.filter(
    (bill) => bill.nextDueOn !== null && (bill.payer === null || bill.payer.former),
  );
}

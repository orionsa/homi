"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import type { Transaction } from "@/lib/db/transaction";
import {
  restoreBill,
  restoreCategory,
  restoreBillPeriod,
  restoreExpense,
  restoreIncomeEntry,
  restoreRecurringIncome,
  restoreRefund,
  restoreTag,
  type DeletedKind,
} from "@/modules/finance";

import type { MoneyFormError } from "../../expenses/actions";
import { moneyAction, moneyErrorOf, revalidateMoney } from "../../money-server";

/** How each kind of deleted record is brought back (later tasks add theirs). */
const RESTORE: Record<DeletedKind, (tx: Transaction, id: string) => Promise<void>> = {
  expense: restoreExpense,
  bill: restoreBill,
  category: restoreCategory,
  income: restoreRecurringIncome,
  incomeEntry: restoreIncomeEntry,
  refund: restoreRefund,
  tag: restoreTag,
  // A skipped payment's id is "<billId>/<YYYY-MM>".
  period: (tx, id) => {
    const [billId = "", dueMonth = ""] = id.split("/");
    return restoreBillPeriod(tx, billId, dueMonth);
  },
};

/** "Restore" on a deleted money record (spec 003, AC-1.7; research R10). */
export async function restoreDeletedAction(
  kind: DeletedKind,
  id: string,
): Promise<{ error: MoneyFormError } | null> {
  const user = await moneyAction("/money/settings/deleted");
  const restore = RESTORE[kind];
  if (!restore) return { error: { code: "not-found" } };
  try {
    await withUserTransaction(user, (tx) => restore(tx, id));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  revalidateMoney();
  return null;
}

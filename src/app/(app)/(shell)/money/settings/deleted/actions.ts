"use server";

import { z } from "zod";

import { withUserTransaction, type Transaction } from "@/lib/db/transaction";
import {
  DELETED_KINDS,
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
import { moneyAction, moneyErrorOf, afterMoneyChange } from "../../money-server";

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
  const known = z.enum(DELETED_KINDS).safeParse(kind);
  if (!known.success) return { error: { code: "not-found" } };
  const restore = RESTORE[known.data];
  try {
    await withUserTransaction(user, (tx) => restore(tx, id));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

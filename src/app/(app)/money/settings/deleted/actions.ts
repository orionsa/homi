"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { restoreExpense, type DeletedKind } from "@/modules/finance";

import type { MoneyFormError } from "../../expenses/actions";
import { moneyAction, moneyErrorOf, revalidateMoney } from "../../money-server";

/** How each kind of deleted record is brought back (later tasks add theirs). */
const RESTORE: Record<DeletedKind, typeof restoreExpense> = {
  expense: restoreExpense,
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

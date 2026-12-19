"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { addRefund, deleteRefund, getRefund, restoreRefund, updateRefund } from "@/modules/finance";

import type { MoneyFormError } from "../expenses/actions";
import { moneyAction, moneyErrorOf, afterMoneyChange } from "../money-server";

/**
 * The refund screens' actions (spec 003, T019; contracts/routes.md
 * `/money/expenses/[id]/refund`, `/money/refunds/[id]`).
 */

export type RefundFormState =
  { error: MoneyFormError } | { done: "added" | "saved"; to: string } | null;

/** Adds a refund to an expense (AC-5.1, AC-5.2) or saves changes to one (AC-5.7); then the expense. */
export async function saveRefundAction(
  _previous: RefundFormState,
  formData: FormData,
): Promise<RefundFormState> {
  const refundId = String(formData.get("refundId") ?? "");
  const expenseId = String(formData.get("expenseId") ?? "");
  const user = await moneyAction(
    refundId ? `/money/refunds/${refundId}` : `/money/expenses/${expenseId}/refund`,
  );
  const input = {
    amount: String(formData.get("amount") ?? ""),
    receivedOn: String(formData.get("receivedOn") ?? "") || undefined,
    description: String(formData.get("description") ?? ""),
  };
  let to = `/money/expenses/${expenseId}`;
  try {
    await withUserTransaction(user, async (tx) => {
      if (refundId) {
        await updateRefund(tx, refundId, input);
        to = `/money/expenses/${(await getRefund(tx, refundId)).expenseId}`;
      } else {
        await addRefund(tx, expenseId, input);
      }
    });
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return { done: refundId ? "saved" : "added", to };
}

type Result = { error: MoneyFormError } | null;

/** Deletes a refund (AC-5.7); "Undo" calls restoreRefundAction. */
export async function deleteRefundAction(refundId: string): Promise<Result> {
  const user = await moneyAction(`/money/refunds/${refundId}`);
  try {
    await withUserTransaction(user, (tx) => deleteRefund(tx, refundId));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

export async function restoreRefundAction(refundId: string): Promise<Result> {
  const user = await moneyAction("/money/settings/deleted");
  try {
    await withUserTransaction(user, (tx) => restoreRefund(tx, refundId));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

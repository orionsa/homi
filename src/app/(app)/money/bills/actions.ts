"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { safeNext } from "@/lib/safe-next";
import { confirmBillPeriod, createBill } from "@/modules/finance";

import type { MoneyFormError } from "../expenses/actions";
import { moneyAction, moneyErrorOf, revalidateMoney } from "../money-server";

/**
 * The bills screens' actions (spec 003, T012; contracts/routes.md
 * `/money/bills…`). Each checks the release switch and the session, then
 * calls the finance module in one user transaction.
 */

export type BillFormState = { error: MoneyFormError } | { done: true; to: string } | null;

function optional(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** Sets up a recurring bill (AC-3.1); then its page. */
export async function createBillAction(
  _previous: BillFormState,
  formData: FormData,
): Promise<BillFormState> {
  const user = await moneyAction("/money/bills/new");
  const counting = optional(formData, "counting");
  let id: string;
  try {
    id = await withUserTransaction(user, (tx) =>
      createBill(tx, {
        name: String(formData.get("name") ?? ""),
        amount: String(formData.get("amount") ?? ""),
        categoryId: String(formData.get("categoryId") ?? ""),
        isMust: formData.get("isMust") !== "nice",
        payerId: optional(formData, "payerId"),
        paymentMethod: String(formData.get("paymentMethod") ?? "") || null,
        frequency: String(formData.get("frequency") ?? ""),
        firstDueOn: String(formData.get("firstDueOn") ?? ""),
        endsOn: optional(formData, "endsOn") ?? null,
        isFixed: formData.get("kind") !== "variable",
        counting,
        spreadSide: counting === "spread" ? optional(formData, "spreadSide") : null,
      }),
    );
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  revalidateMoney();
  return { done: true, to: `/money/bills/${id}` };
}

export type ConfirmState =
  { error: MoneyFormError } | { done: "confirmed" | "alreadyPaid"; to: string } | null;

/**
 * "Paid" (a fixed bill) or "Enter amount" (a variable one) on one payment
 * (AC-3.3, AC-3.7): from the payment's page with its fields, or straight
 * from the "Bills waiting for you" card with the expected amount and date.
 */
export async function confirmPeriodAction(
  _previous: ConfirmState,
  formData: FormData,
): Promise<ConfirmState> {
  const billId = String(formData.get("billId") ?? "");
  const dueMonth = String(formData.get("dueMonth") ?? "");
  const user = await moneyAction(`/money/bills/${billId}/${dueMonth}`);
  const coversMonths = optional(formData, "coversMonths");
  const back = safeNext(formData.get("back"), "/money");
  try {
    const result = await withUserTransaction(user, (tx) =>
      confirmBillPeriod(tx, billId, dueMonth, {
        paidOn: optional(formData, "paidOn"),
        amount: optional(formData, "amount"),
        coversFrom: optional(formData, "coversFrom"),
        coversMonths: coversMonths === undefined ? undefined : Number(coversMonths),
      }),
    );
    revalidateMoney();
    return { done: result.alreadyPaid ? "alreadyPaid" : "confirmed", to: back };
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
}

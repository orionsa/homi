"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { safeNext } from "@/lib/safe-next";
import {
  confirmBillPeriod,
  confirmPastBillPeriods,
  createBill,
  deleteBill,
  restoreBill,
  skipBillPeriod,
  updateBill,
} from "@/modules/finance";

import type { MoneyFormError } from "../expenses/actions";
import { moneyAction, moneyErrorOf, afterMoneyChange } from "../money-server";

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
    id = await withUserTransaction(user, async (tx) => {
      const created = await createBill(tx, {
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
      });
      // A first payment date in the past: "Mark them all as paid" (edge case).
      if (formData.get("markAllPaid") === "yes") await confirmPastBillPeriods(tx, created);
      return created;
    });
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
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
    await afterMoneyChange();
    return { done: result.alreadyPaid ? "alreadyPaid" : "confirmed", to: back };
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
}

export type ChangeBillState = { error: MoneyFormError } | { done: true } | null;

/** What the change form sent, only the fields that differ from what it showed. */
function changedFields(formData: FormData) {
  const changed = (name: string) => {
    const value = String(formData.get(name) ?? "");
    return value !== String(formData.get(`initial_${name}`) ?? "") ? value : undefined;
  };
  const amount = changed("amount");
  const categoryId = changed("categoryId");
  const isMust = changed("isMust");
  const payerId = changed("payerId");
  const paymentMethod = changed("paymentMethod");
  return {
    ...(amount !== undefined ? { amount } : {}),
    ...(categoryId !== undefined ? { categoryId } : {}),
    ...(isMust !== undefined ? { isMust: isMust !== "nice" } : {}),
    ...(payerId !== undefined ? { payerId } : {}),
    ...(paymentMethod !== undefined ? { paymentMethod: paymentMethod || null } : {}),
  };
}

/**
 * Changes a bill's amount, category, must, payer or payment method, "just
 * this one" payment or "from now on" (AC-3.8, AC-4.8).
 */
export async function changeBillAction(
  _previous: ChangeBillState,
  formData: FormData,
): Promise<ChangeBillState> {
  const billId = String(formData.get("billId") ?? "");
  const user = await moneyAction(`/money/bills/${billId}`);
  try {
    await withUserTransaction(user, (tx) =>
      updateBill(tx, billId, changedFields(formData), {
        scope: String(formData.get("scope") ?? "this"),
        dueMonth: String(formData.get("dueMonth") ?? ""),
      }),
    );
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return { done: true };
}

/** Stops a bill with an end date, or takes the end date away (AC-3.9). */
export async function stopBillAction(
  _previous: ChangeBillState,
  formData: FormData,
): Promise<ChangeBillState> {
  const billId = String(formData.get("billId") ?? "");
  const user = await moneyAction(`/money/bills/${billId}`);
  try {
    await withUserTransaction(user, (tx) =>
      updateBill(tx, billId, { endsOn: optional(formData, "endsOn") ?? null }),
    );
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return { done: true };
}

/** Deletes a bill (AC-3.10); the page offers "Undo", which calls restoreBillAction. */
export async function deleteBillAction(billId: string): Promise<{ error: MoneyFormError } | null> {
  const user = await moneyAction(`/money/bills/${billId}`);
  try {
    await withUserTransaction(user, (tx) => deleteBill(tx, billId));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

/** Brings a deleted bill back, from this month on (AC-3.10). */
export async function restoreBillAction(billId: string): Promise<{ error: MoneyFormError } | null> {
  const user = await moneyAction("/money/settings/deleted");
  try {
    await withUserTransaction(user, (tx) => restoreBill(tx, billId));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

/** Skips one payment (edge case); "Deleted" brings it back. */
export async function skipPeriodAction(
  billId: string,
  dueMonth: string,
): Promise<{ error: MoneyFormError } | null> {
  const user = await moneyAction(`/money/bills/${billId}/${dueMonth}`);
  try {
    await withUserTransaction(user, (tx) => skipBillPeriod(tx, billId, dueMonth));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

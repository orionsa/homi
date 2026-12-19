"use server";

import { withUserTransaction, type Transaction } from "@/lib/db/transaction";
import { monthOf } from "@/lib/months";
import { isReleased } from "@/lib/release";
import { safeNext } from "@/lib/safe-next";
import {
  createExpense,
  createStore,
  createTag,
  deleteExpense,
  getExpense,
  restoreExpense,
  updateExpense,
  type FinanceErrorCode,
} from "@/modules/finance";
import { getTaskForExpense } from "@/modules/tasks";

import { moneyAction, moneyErrorOf, afterMoneyChange } from "../money-server";

/**
 * The expense screens' actions (spec 003, T009; contracts/routes.md
 * `/money/expenses/…`). Each checks the release switch and the session,
 * then calls the finance module in one user transaction; the module checks
 * everything again. Refusals come back as translation keys.
 */

export type MoneyFormError = { code: FinanceErrorCode; remaining?: number };

export type ExpenseFormState =
  { error: MoneyFormError } | { done: "added" | "saved"; to: string } | null;

/** An optional text field: empty means "not given". */
function optional(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);
  return typeof value === "string" && value !== "" ? value : undefined;
}

/**
 * The expense as the form sent it (ExpenseForm). When editing, the amount,
 * category, must, payer and payment method are sent only if they changed
 * from what the form showed (`initial_*`): so "from now on" on a bill's
 * expense passes only real changes to the bill (AC-1.8), and an untouched
 * former payer is never checked again.
 */
function expenseFrom(formData: FormData) {
  const editing = formData.get("initial_sent") === "yes";
  const changed = (name: string) =>
    !editing || String(formData.get(name) ?? "") !== String(formData.get(`initial_${name}`) ?? "");
  return {
    ...(changed("amount") ? { amount: String(formData.get("amount") ?? "") } : {}),
    ...(changed("categoryId") ? { categoryId: String(formData.get("categoryId") ?? "") } : {}),
    ...(changed("isMust") ? { isMust: formData.get("isMust") !== "nice" } : {}),
    paidOn: optional(formData, "paidOn"),
    ...(changed("paidBy") ? { paidBy: optional(formData, "paidBy") } : {}),
    ...(changed("paymentMethod")
      ? { paymentMethod: String(formData.get("paymentMethod") ?? "") || null }
      : {}),
    description: String(formData.get("description") ?? ""),
    ...(formData.get("forWhomSent") === "yes"
      ? { forWhom: formData.getAll("forWhom").map(String) }
      : {}),
  };
}

/**
 * Where a new expense came from (spec 007, AC-8.3; research R9): a task,
 * when the form names one of the house's tasks and tasks is released. The
 * task is read again here, so a made-up or foreign id makes a plain
 * expense, never a link.
 */
async function originFrom(tx: Transaction, formData: FormData) {
  const taskId = optional(formData, "taskId");
  if (!taskId || !(await isReleased("tasks"))) return undefined;
  const task = await getTaskForExpense(tx, taskId);
  return task ? { source: "task" as const, sourceId: task.id } : undefined;
}

/** Adds an expense (quick add, AC-1.1–1.4) or saves changes to one (AC-1.6); then back where the person came from. */
export async function saveExpenseAction(
  _previous: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const expenseId = optional(formData, "expenseId");
  const back = safeNext(formData.get("back"), "/money");
  const user = await moneyAction(
    expenseId ? `/money/expenses/${expenseId}` : "/money/expenses/new",
  );
  const expense = expenseFrom(formData);
  try {
    await withUserTransaction(user, async (tx) => {
      // Tags (AC-6.1): new names typed in the tags field are created first.
      if (formData.get("tagsSent") === "yes") {
        const created: string[] = [];
        for (const name of formData.getAll("tagsNew"))
          created.push(await createTag(tx, String(name)));
        Object.assign(expense, { tagIds: [...formData.getAll("tags").map(String), ...created] });
      }
      // The store (AC-7.6): a new name typed in the store field is created first.
      if (formData.get("storeSent") === "yes") {
        const newName = formData.get("storeNew");
        const storeId =
          typeof newName === "string" && newName !== ""
            ? await createStore(tx, newName)
            : String(formData.get("store") ?? "") || null;
        Object.assign(expense, { storeId });
      }
      if (expenseId) {
        await updateExpense(tx, expenseId, expense, String(formData.get("scope") ?? "this"));
      } else await createExpense(tx, expense, await originFrom(tx, formData));
    });
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return { done: expenseId ? "saved" : "added", to: back };
}

export type DeleteResult = { month: string } | { error: MoneyFormError };

/** Deletes an expense (AC-1.7); the page offers "Undo", which calls restoreExpenseAction. */
export async function deleteExpenseAction(expenseId: string): Promise<DeleteResult> {
  const user = await moneyAction(`/money/expenses/${expenseId}`);
  try {
    const month = await withUserTransaction(user, async (tx) => {
      const { paidOn } = await getExpense(tx, expenseId);
      await deleteExpense(tx, expenseId);
      return monthOf(paidOn);
    });
    await afterMoneyChange();
    return { month };
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
}

/** Brings a deleted expense back unchanged (AC-1.7): "Undo", or "Deleted" in money settings. */
export async function restoreExpenseAction(
  expenseId: string,
): Promise<{ error: MoneyFormError } | null> {
  const user = await moneyAction("/money/settings/deleted");
  try {
    await withUserTransaction(user, (tx) => restoreExpense(tx, expenseId));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

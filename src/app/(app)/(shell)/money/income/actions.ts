"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  addOneOffIncome,
  createRecurringIncome,
  deleteIncomeEntry,
  deleteRecurringIncome,
  getIncomeEntry,
  restoreIncomeEntry,
  restoreRecurringIncome,
  updateIncomeEntry,
  updateRecurringIncome,
} from "@/modules/finance";

import type { MoneyFormError } from "../expenses/actions";
import { moneyAction, moneyErrorOf, afterMoneyChange } from "../money-server";

/**
 * The income screens' actions (spec 003, T016; contracts/routes.md
 * `/money/income…`). Each checks the release switch and the session, then
 * calls the finance module in one user transaction.
 */

export type IncomeFormState =
  { error: MoneyFormError } | { done: "added" | "saved" | "stopped"; to: string } | null;

function optional(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** Adds one-off income (AC-4.3) or sets up recurring income (AC-4.1); then the month's income. */
export async function addIncomeAction(
  _previous: IncomeFormState,
  formData: FormData,
): Promise<IncomeFormState> {
  const user = await moneyAction("/money/income/new");
  const recurring = formData.get("kind") === "recurring";
  try {
    await withUserTransaction(user, async (tx) => {
      if (recurring) {
        await createRecurringIncome(tx, {
          name: String(formData.get("name") ?? ""),
          amount: String(formData.get("amount") ?? ""),
          memberId: String(formData.get("memberId") ?? ""),
          startsMonth: String(formData.get("startsMonth") ?? ""),
          endsMonth: optional(formData, "endsMonth") ?? null,
        });
      } else {
        await addOneOffIncome(tx, {
          amount: String(formData.get("amount") ?? ""),
          receivedOn: optional(formData, "receivedOn"),
          memberId: String(formData.get("memberId") ?? ""),
          description: String(formData.get("description") ?? ""),
        });
      }
    });
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return { done: "added", to: "/money/income" };
}

/**
 * Saves an income entry (AC-4.4, AC-4.5). A month of recurring income asks
 * "just this month" or "from now on" for its amount.
 */
export async function saveIncomeEntryAction(
  _previous: IncomeFormState,
  formData: FormData,
): Promise<IncomeFormState> {
  const entryId = String(formData.get("entryId") ?? "");
  const user = await moneyAction(`/money/income/entries/${entryId}`);
  let to = "/money/income";
  try {
    await withUserTransaction(user, async (tx) => {
      const entry = await getIncomeEntry(tx, entryId);
      to = `/money/income?month=${entry.month}`;
      const amount = String(formData.get("amount") ?? "");
      const description = String(formData.get("description") ?? "");
      if (entry.source === "recurring" && entry.incomeId) {
        const scope = String(formData.get("scope") ?? "this");
        if (scope === "from-now-on") {
          await updateRecurringIncome(
            tx,
            entry.incomeId,
            { amount },
            { scope, month: entry.month },
          );
          await updateIncomeEntry(tx, entryId, { description });
        } else {
          await updateIncomeEntry(tx, entryId, { amount, description });
        }
      } else {
        await updateIncomeEntry(tx, entryId, {
          amount,
          description,
          receivedOn: optional(formData, "receivedOn"),
          // Whose only when it changed, so a former owner can stay as they are.
          ...(String(formData.get("memberId") ?? "") !==
          String(formData.get("initial_memberId") ?? "")
            ? { memberId: String(formData.get("memberId") ?? "") }
            : {}),
        });
      }
    });
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return { done: "saved", to };
}

/** Saves a recurring income's name, whose it is and its end month (AC-4.6). */
export async function saveRecurringIncomeAction(
  _previous: IncomeFormState,
  formData: FormData,
): Promise<IncomeFormState> {
  const incomeId = String(formData.get("incomeId") ?? "");
  const user = await moneyAction(`/money/income/recurring/${incomeId}`);
  const owner = String(formData.get("memberId") ?? "");
  try {
    await withUserTransaction(user, (tx) =>
      updateRecurringIncome(tx, incomeId, {
        name: String(formData.get("name") ?? ""),
        endsMonth: optional(formData, "endsMonth") ?? null,
        ...(owner !== String(formData.get("initial_memberId") ?? "") ? { memberId: owner } : {}),
      }),
    );
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return { done: "saved", to: "/money/income" };
}

type Result = { error: MoneyFormError } | null;

async function run(
  user: Awaited<ReturnType<typeof moneyAction>>,
  step: Parameters<typeof withUserTransaction<void>>[1],
): Promise<Result> {
  try {
    await withUserTransaction(user, step);
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

/** Deletes an entry (AC-4.5); "Undo" calls restoreIncomeEntryAction. */
export async function deleteIncomeEntryAction(entryId: string): Promise<Result> {
  const user = await moneyAction(`/money/income/entries/${entryId}`);
  return run(user, (tx) => deleteIncomeEntry(tx, entryId));
}

export async function restoreIncomeEntryAction(entryId: string): Promise<Result> {
  const user = await moneyAction("/money/settings/deleted");
  return run(user, (tx) => restoreIncomeEntry(tx, entryId));
}

/** Deletes recurring income (AC-4.6); "Undo" calls restoreRecurringIncomeAction. */
export async function deleteRecurringIncomeAction(incomeId: string): Promise<Result> {
  const user = await moneyAction(`/money/income/recurring/${incomeId}`);
  return run(user, (tx) => deleteRecurringIncome(tx, incomeId));
}

export async function restoreRecurringIncomeAction(incomeId: string): Promise<Result> {
  const user = await moneyAction("/money/settings/deleted");
  return run(user, (tx) => restoreRecurringIncome(tx, incomeId));
}

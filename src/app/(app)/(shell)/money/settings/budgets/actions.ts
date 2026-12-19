"use server";

import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { isReleased } from "@/lib/release";
import { removeBudget, setBudget } from "@/modules/finance";

import type { MoneyFormError } from "../../expenses/actions";
import { moneyAction, moneyErrorOf, afterMoneyChange } from "../../money-server";

/**
 * Budgets' actions (spec 009, T006; contracts/routes.md, "Rules for the
 * changed routes"): each validates with finance's schemas inside the
 * command, runs in one user transaction, and on success shows on every
 * money page and Today (`afterMoneyChange`). Refusals come back as
 * "financeErrors" keys. Both need the `finance` and `dashboard` switches.
 */

const PATH = "/money/settings/budgets";

export type BudgetActionResult = { error: MoneyFormError } | null;

/**
 * Sets or changes a category's budget from this month on (AC-1.2, AC-1.3),
 * and puts it back after a removal (the undo toast, AC-1.4). `amount` is as
 * typed ("500.50") or in agorot.
 */
export async function setBudgetAction(
  categoryId: string,
  amount: string | number,
): Promise<BudgetActionResult> {
  const user = await moneyAction(PATH);
  if (!(await isReleased("dashboard"))) notFound();
  try {
    await withUserTransaction(user, (tx) => setBudget(tx, { categoryId, amount }));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

/** Ends a category's budget from this month on (AC-1.4); answers the old amount for "Undo". */
export async function removeBudgetAction(
  categoryId: string,
): Promise<{ previousAmount: number } | { error: MoneyFormError }> {
  const user = await moneyAction(PATH);
  if (!(await isReleased("dashboard"))) notFound();
  let removed: { previousAmount: number };
  try {
    removed = await withUserTransaction(user, (tx) => removeBudget(tx, { categoryId }));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return removed;
}

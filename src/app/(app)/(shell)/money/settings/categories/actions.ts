"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  createCategory,
  deleteCategory,
  listCategories,
  reorderCategories,
  restoreCategory,
  setCategoryHidden,
  updateCategory,
} from "@/modules/finance";
import { moveListsToCategory } from "@/modules/shopping";

import type { MoneyFormError } from "../../expenses/actions";
import { moneyAction, moneyErrorOf, afterMoneyChange } from "../../money-server";

/** The category settings' actions (spec 003, T022; contracts/routes.md `/money/settings/categories`). */

type Result = { error: MoneyFormError } | null;
export type CategoryFormState = { error: MoneyFormError } | { done: true; to: string } | null;

function look(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    emoji: String(formData.get("emoji") ?? ""),
    color: String(formData.get("color") ?? ""),
  };
}

/** Adds a category (AC-7.2). */
export async function addCategoryAction(
  _previous: CategoryFormState,
  formData: FormData,
): Promise<CategoryFormState> {
  const user = await moneyAction("/money/settings/categories");
  try {
    await withUserTransaction(user, (tx) => createCategory(tx, look(formData)));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return { done: true, to: "/money/settings/categories" };
}

/** Renames a category or changes its look (AC-7.2). */
export async function saveCategoryAction(
  _previous: CategoryFormState,
  formData: FormData,
): Promise<CategoryFormState> {
  const categoryId = String(formData.get("categoryId") ?? "");
  const user = await moneyAction(`/money/settings/categories/${categoryId}`);
  const change = look(formData);
  try {
    await withUserTransaction(user, (tx) =>
      updateCategory(tx, categoryId, {
        // A default category's name field is left as shown: only a change renames it.
        ...(change.name !== String(formData.get("initial_name") ?? "")
          ? { name: change.name }
          : {}),
        emoji: change.emoji,
        color: change.color,
      }),
    );
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return { done: true, to: "/money/settings/categories" };
}

/** Moves a category one place up or down in the house's order (AC-7.3). */
export async function moveCategoryAction(categoryId: string, by: -1 | 1): Promise<Result> {
  const user = await moneyAction("/money/settings/categories");
  try {
    await withUserTransaction(user, async (tx) => {
      const ids = (await listCategories(tx, { includeHidden: true })).map(
        (category) => category.id,
      );
      const from = ids.indexOf(categoryId);
      const to = from + by;
      if (from === -1 || to < 0 || to >= ids.length) return;
      [ids[from], ids[to]] = [ids[to]!, ids[from]!];
      await reorderCategories(tx, ids);
    });
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

/** Hides or shows a category (AC-7.4). */
export async function setCategoryHiddenAction(
  categoryId: string,
  hidden: boolean,
): Promise<Result> {
  const user = await moneyAction("/money/settings/categories");
  try {
    await withUserTransaction(user, (tx) => setCategoryHidden(tx, categoryId, hidden));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

/**
 * Deletes a category, moving what's in it first when asked to (AC-7.5). The
 * shopping lists that use it follow, in the same change (spec 005 edge case,
 * research R6): to the category chosen, or to none when nothing was moved, so
 * their finish form asks. Money calls shopping here, never the other way;
 * the finance module itself doesn't know about shopping.
 */
export async function deleteCategoryAction(categoryId: string, moveTo: string): Promise<Result> {
  const user = await moneyAction(`/money/settings/categories/${categoryId}`);
  try {
    await withUserTransaction(user, async (tx) => {
      await deleteCategory(tx, categoryId, moveTo || undefined);
      await moveListsToCategory(tx, categoryId, moveTo || null);
    });
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

export async function restoreCategoryAction(categoryId: string): Promise<Result> {
  const user = await moneyAction("/money/settings/deleted");
  try {
    await withUserTransaction(user, (tx) => restoreCategory(tx, categoryId));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

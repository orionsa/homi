"use server";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import {
  deleteList,
  getListSettings,
  removeRegularItem,
  reorderRegularItems,
  saveRegularItem,
  updateList,
} from "@/modules/shopping";

import { revalidateShopping, shoppingAction, shoppingErrorOf } from "../../../shopping-server";
import type { ShoppingActionError } from "../actions";

/**
 * A recurring list's settings actions (spec 005, T015; contracts/routes.md
 * `/shopping/lists/[id]/settings`). Each checks the release switches and the
 * session, then calls the shopping module in one user transaction; the
 * module checks everything again.
 */

type Result = null | ShoppingActionError;

const here = (listId: string) => `/shopping/lists/${listId}/settings`;

/** Runs the change for the signed-in person; a refusal comes back as its code. */
async function saved(
  user: SignedInUser,
  step: Parameters<typeof withUserTransaction>[1],
): Promise<Result> {
  try {
    await withUserTransaction(user, step);
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
  revalidateShopping();
  return null;
}

/** Renames the list (Supermarket's may be emptied) or changes its category (AC-3.5). */
export async function updateListAction(
  listId: string,
  input: { name: string; categoryId: string },
): Promise<Result> {
  const user = await shoppingAction(here(listId));
  return saved(user, (tx) => updateList(tx, { listId, ...input }));
}

/** Adds a regular item, or changes one (AC-3.1); it applies from the next list (AC-3.2). */
export async function saveRegularItemAction(
  listId: string,
  input: {
    regularItemId?: string;
    name: string;
    group: string;
    defaultQuantity: string;
    isNotMust: boolean;
  },
): Promise<Result> {
  const user = await shoppingAction(here(listId));
  return saved(user, (tx) => saveRegularItem(tx, { listId, ...input }));
}

export async function removeRegularItemAction(
  listId: string,
  regularItemId: string,
): Promise<Result> {
  const user = await shoppingAction(here(listId));
  return saved(user, (tx) => removeRegularItem(tx, regularItemId));
}

/** Moves a regular item one place up or down (AC-3.1). */
export async function moveRegularItemAction(
  listId: string,
  regularItemId: string,
  by: -1 | 1,
): Promise<Result> {
  const user = await shoppingAction(here(listId));
  return saved(user, async (tx) => {
    const ids = (await getListSettings(tx, listId)).regularItems.map((item) => item.id);
    const from = ids.indexOf(regularItemId);
    const to = from + by;
    if (from === -1 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    await reorderRegularItems(tx, listId, ids);
  });
}

/** Deletes the list, not Supermarket (AC-3.6); "Undo" restores it. */
export async function deleteListAction(listId: string): Promise<Result> {
  const user = await shoppingAction(here(listId));
  return saved(user, (tx) => deleteList(tx, listId));
}

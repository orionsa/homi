"use server";

import { revalidatePath } from "next/cache";

import { getMembership } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { sendHouseAfterResponse } from "@/lib/notifications/send-after";
import { itemLines } from "@/lib/item-lines";
import {
  addItem,
  addItems,
  removeItem,
  restoreItem,
  setChecked,
  setGoing,
  suggestItems,
  updateItem,
  type ShoppingErrorCode,
  type Suggestion,
} from "@/modules/shopping";

import { revalidateShopping, shoppingAction, shoppingErrorOf } from "../../shopping-server";

/**
 * The list page's actions (spec 005, T008; contracts/routes.md
 * `/shopping/lists/[id]`). Each checks the release switches and the session,
 * then calls the shopping module in one user transaction; the module checks
 * everything again. Refusals come back as translation keys; anything else
 * fails the request, and the screen says it wasn't saved (research R11).
 */

export type ShoppingActionError = {
  /** `line`: the line that is the problem, when a list was added (spec 014, AC-3.4). */
  error: { code: ShoppingErrorCode; line?: string };
};

/** What the add field suggests while typing (AC-1.2; research R3). */
export async function suggestAction(listId: string, text: string): Promise<Suggestion[]> {
  const user = await shoppingAction(`/shopping/lists/${listId}`);
  try {
    return await withUserTransaction(user, (tx) => suggestItems(tx, listId, text));
  } catch (error) {
    shoppingErrorOf(error);
    return [];
  }
}

/**
 * Adds one item: a tapped suggestion, with the quantity typed beside it, if any
 * (AC-1.2, AC-1.8; spec 014, AC-1.6). A name already on the list comes back as
 * `existing`, so the screen opens it.
 */
export async function addItemAction(
  listId: string,
  input: { tripId: string; name: string; regularItemId?: string; quantity?: string },
): Promise<{ itemId: string; existing: boolean; name: string } | ShoppingActionError> {
  const user = await shoppingAction(`/shopping/lists/${listId}`);
  try {
    const added = await withUserTransaction(user, async (tx) => {
      const result = await addItem(tx, input);
      // Someone else added it a moment ago: the quantity typed still counts (spec 014, AC-3.1).
      if (result.existing && input.quantity) {
        await updateItem(tx, { itemId: result.item.id, quantity: input.quantity });
      }
      return result;
    });
    revalidateShopping();
    // The name as stored: "milk" typed may be "Milk" already on the list.
    return { itemId: added.item.id, existing: added.existing, name: added.item.name };
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
}

/**
 * Adds a whole list, one item per line, or nothing at all (spec 014, AC-1.3):
 * how many were added, updated and left as they were. `existingId` is the item
 * already on the list when it was the only line and nothing changed (AC-3.2).
 */
export async function addItemsAction(
  listId: string,
  input: { tripId: string; lines: string[] },
): Promise<
  { added: number; updated: number; unchanged: number; existingId?: string } | ShoppingActionError
> {
  const user = await shoppingAction(`/shopping/lists/${listId}`);
  try {
    const { added, updated, unchanged } = await withUserTransaction(user, (tx) =>
      addItems(tx, input),
    );
    revalidateShopping();
    const onlyLine = input.lines.flatMap(itemLines).length === 1;
    return {
      added: added.length,
      updated: updated.length,
      unchanged: unchanged.length,
      ...(onlyLine && unchanged[0] ? { existingId: unchanged[0].id } : {}),
    };
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
}

/** Changes an item's quantity, note or group (AC-1.3, AC-1.4). */
export async function updateItemAction(
  listId: string,
  input: { itemId: string; quantity?: string; note?: string; group?: string },
): Promise<null | ShoppingActionError> {
  const user = await shoppingAction(`/shopping/lists/${listId}`);
  try {
    await withUserTransaction(user, (tx) => updateItem(tx, input));
    revalidateShopping();
    return null;
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
}

/** Removes an item from the list; "Undo" brings it back (AC-1.5). */
export async function removeItemAction(
  listId: string,
  itemId: string,
): Promise<null | ShoppingActionError> {
  const user = await shoppingAction(`/shopping/lists/${listId}`);
  try {
    await withUserTransaction(user, (tx) => removeItem(tx, itemId));
    revalidateShopping();
    return null;
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
}

/** "Undo" after removing an item (AC-1.5). */
export async function restoreItemAction(
  listId: string,
  itemId: string,
): Promise<null | ShoppingActionError> {
  const user = await shoppingAction(`/shopping/lists/${listId}`);
  try {
    await withUserTransaction(user, (tx) => restoreItem(tx, itemId));
    revalidateShopping();
    return null;
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
}

/** Checks an item in shopping mode, or unchecks it (AC-2.2): who and when are recorded. */
export async function setCheckedAction(
  listId: string,
  itemId: string,
  checked: boolean,
): Promise<null | ShoppingActionError> {
  const user = await shoppingAction(`/shopping/lists/${listId}/shop`);
  try {
    await withUserTransaction(user, (tx) => setChecked(tx, itemId, checked));
    revalidateShopping();
    return null;
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
}

/**
 * "I'm going shopping" / "Not going after all" (AC-6.1; research R8). The
 * other phones see it live; `null` when saved.
 */
export async function setGoingAction(
  listId: string,
  tripId: string,
  going: unknown,
): Promise<ShoppingActionError | null> {
  const user = await shoppingAction(`/shopping/lists/${listId}`);
  try {
    await withUserTransaction(user, (tx) => setGoing(tx, tripId, going));
    revalidateShopping();
    // The home screen shows the sign too.
    revalidatePath("/");
    // Spec 008 (AC-3.5): the other adults' "going shopping" goes right away.
    const current = await getMembership();
    if (current) sendHouseAfterResponse(current.house.id);
    return null;
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
}

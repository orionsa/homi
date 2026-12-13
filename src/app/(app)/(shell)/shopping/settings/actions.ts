"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listLists, reorderLists, restoreList } from "@/modules/shopping";

import type { ShoppingActionError } from "../lists/[id]/actions";
import { revalidateShopping, shoppingAction, shoppingErrorOf } from "../shopping-server";

/**
 * Shopping settings' actions (spec 005, T015; contracts/routes.md
 * `/shopping/settings`): the lists' order and "Restore". Each checks the
 * release switches and the session, then calls the shopping module in one
 * user transaction.
 */

/** Moves a recurring list one place up or down; Supermarket stays first (AC-3.5). */
export async function moveListAction(
  listId: string,
  by: -1 | 1,
): Promise<null | ShoppingActionError> {
  const user = await shoppingAction("/shopping/settings");
  try {
    await withUserTransaction(user, async (tx) => {
      const ids = (await listLists(tx))
        .filter((list) => list.kind === "recurring" && !list.isMain)
        .map((list) => list.id);
      const from = ids.indexOf(listId);
      const to = from + by;
      if (from === -1 || to < 0 || to >= ids.length) return;
      [ids[from], ids[to]] = [ids[to]!, ids[from]!];
      await reorderLists(tx, ids);
    });
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
  revalidateShopping();
  return null;
}

/** Brings a deleted list back, as it was (AC-3.6, AC-4.4). */
export async function restoreListAction(listId: string): Promise<null | ShoppingActionError> {
  const user = await shoppingAction("/shopping/settings");
  try {
    await withUserTransaction(user, (tx) => restoreList(tx, listId));
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
  revalidateShopping();
  return null;
}

"use server";

import { revalidatePath } from "next/cache";

import { withUserTransaction } from "@/lib/db/transaction";
import { saveShoppingSetup } from "@/modules/shopping";

import type { ShoppingActionError } from "../../(shell)/shopping/lists/[id]/actions";
import { shoppingAction, shoppingErrorOf } from "../../(shell)/shopping/shopping-server";

/**
 * Saves the "Shopping" setup step (spec 005, AC-7.2): the items become the
 * Supermarket list's regular items and are on its current list, and the step
 * is finished. Gated like every shopping action.
 */
export async function saveShoppingSetupAction(items: unknown): Promise<ShoppingActionError | null> {
  const user = await shoppingAction("/setup/shopping");
  try {
    await withUserTransaction(user, (tx) => saveShoppingSetup(tx, { items }));
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
  revalidatePath("/", "layout");
  return null;
}

"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { createQuickList } from "@/modules/shopping";

import type { ShoppingActionError } from "../../lists/[id]/actions";
import { revalidateShopping, shoppingAction, shoppingErrorOf } from "../../shopping-server";

/** Adds a quick list with an optional name (spec 005, AC-4.1). Returns its id. */
export async function createQuickListAction(input: {
  name: string;
}): Promise<{ listId: string } | ShoppingActionError> {
  const user = await shoppingAction("/shopping/quick/new");
  try {
    const listId = await withUserTransaction(user, (tx) => createQuickList(tx, input));
    revalidateShopping();
    return { listId };
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
}

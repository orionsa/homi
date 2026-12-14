"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { createList } from "@/modules/shopping";

import type { ShoppingActionError } from "../[id]/actions";
import { revalidateShopping, shoppingAction, shoppingErrorOf } from "../../shopping-server";

/** Adds a recurring list with its name and category (spec 005, AC-3.4). Returns its id. */
export async function createListAction(input: {
  name: string;
  categoryId: string;
}): Promise<{ listId: string } | ShoppingActionError> {
  const user = await shoppingAction("/shopping/lists/new");
  try {
    const listId = await withUserTransaction(user, (tx) => createList(tx, input));
    revalidateShopping();
    return { listId };
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
}

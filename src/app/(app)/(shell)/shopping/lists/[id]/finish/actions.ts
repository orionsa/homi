"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { finishTrip } from "@/modules/shopping";

import { revalidateShopping, shoppingAction, shoppingErrorOf } from "../../../shopping-server";
import { afterMoneyChange } from "../../../../money/money-server";
import type { ShoppingActionError } from "../actions";

/**
 * Finishes the list's current trip (spec 005, AC-2.5–2.7, AC-2.9; research
 * R4): the expenses in money, the trip archived and the next list started
 * (a quick list is archived instead, AC-4.3), in one change. The module
 * checks everything again; a refusal comes back as its code (for example
 * "already-finished" when someone was first, "not-going" when the caller
 * isn't the one going shopping).
 */
export async function finishTripAction(
  listId: string,
  input: {
    tripId: string;
    storeId?: string;
    newStoreName?: string;
    /** In agorot (or as typed); the module reads and checks both. */
    mustAmount: number | string;
    notMustAmount: number | string;
    /** Each expense's description in money (AC-2.5); the module checks them. */
    mustDescription?: string;
    notMustDescription?: string;
    categoryId?: string;
    carryOverItemIds: string[];
    /** A quick list's: the recurring list its carried items go to (AC-4.3). */
    moveToListId?: string;
  },
): Promise<{ finished: true } | ShoppingActionError> {
  const user = await shoppingAction(`/shopping/lists/${listId}/finish`);
  try {
    await withUserTransaction(user, (tx) => finishTrip(tx, input));
    revalidateShopping();
    // Money's month and expenses show the new expenses.
    await afterMoneyChange();
    return { finished: true };
  } catch (error) {
    return { error: shoppingErrorOf(error) };
  }
}

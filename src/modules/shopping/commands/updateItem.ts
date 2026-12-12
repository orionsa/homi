import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors } from "../errors";
import { changeItem, lockCurrentItem, type TripItem } from "../items";
import { updateItemSchema } from "../schemas";

/**
 * Changes an item on a current trip (spec 005, AC-1.3, AC-1.4): its quantity,
 * note or group. A field left out stays as it is; an empty quantity or note
 * clears it. When two adults change it at the same moment, the later change
 * wins (spec, edge cases). A finished trip: `not-current`.
 */
export async function updateItem(tx: Transaction, input: unknown): Promise<TripItem> {
  const { house } = await requireMember(tx);
  const change = updateItemSchema.parse(input);
  const item = await lockCurrentItem(tx, house.id, change.itemId);
  const values = {
    ...(change.quantity !== undefined && { quantity: change.quantity }),
    ...(change.note !== undefined && { note: change.note }),
    ...(change.group !== undefined && { group_key: change.group }),
  };
  // Nothing to change: the item as it is.
  if (Object.keys(values).length === 0) return item;
  return refusalsAsShoppingErrors(() => changeItem(tx, item.id, values));
}

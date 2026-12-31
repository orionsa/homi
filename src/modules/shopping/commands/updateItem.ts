import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors } from "../errors";
import { DEFAULT_GROUP } from "../groups";
import { changeItem, currentTripOf, lockCurrentItem, type TripItem } from "../items";
import { nameKey } from "../names";
import { updateItemSchema } from "../schemas";

/**
 * Changes an item on a current trip (spec 005, AC-1.3, AC-1.4): its quantity,
 * note or group. A field left out stays as it is; an empty quantity or note
 * clears it. When two adults change it at the same moment, the later change
 * wins (spec, edge cases). A finished trip: `not-current`.
 *
 * A group also reaches the list's regular item of the same name while that one
 * is under "Other", so the next list starts with it (spec 014, AC-2.5). A
 * regular item that has a group changes only in the list's settings.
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
  return refusalsAsShoppingErrors(async () => {
    const changed = await changeItem(tx, item.id, values);
    if (change.group !== undefined && change.group !== DEFAULT_GROUP) {
      const { listId } = await currentTripOf(tx, house.id, item.tripId);
      await tx
        .updateTable("shopping.regular_items")
        .set({ group_key: change.group })
        .where("house_id", "=", house.id)
        .where("list_id", "=", listId)
        .where("name_key", "=", nameKey(item.name))
        .where("group_key", "=", DEFAULT_GROUP)
        .where("deleted_at", "is", null)
        .execute();
    }
    return changed;
  });
}

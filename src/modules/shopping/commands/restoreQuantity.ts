import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors } from "../errors";
import { changeItem, lockCurrentItem } from "../items";
import { idSchema } from "../schemas";

/**
 * Gives an item back the quantity it had, or none (spec 016, AC-4.1): "Undo"
 * of a message that changed it. The rest of the item stays as it is, which the
 * ordinary edit (`updateItem`) doesn't do. A finished trip: `not-current`.
 */
export async function restoreQuantity(
  tx: Transaction,
  itemId: string,
  quantity: string | null,
): Promise<void> {
  const { house } = await requireMember(tx);
  const item = await lockCurrentItem(tx, house.id, idSchema.parse(itemId));
  await refusalsAsShoppingErrors(() => changeItem(tx, item.id, { quantity }));
}

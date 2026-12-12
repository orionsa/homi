import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors } from "../errors";
import { changeItem, lockCurrentItem, type TripItem } from "../items";
import { idSchema } from "../schemas";

/**
 * Removes an item from the current trip (spec 005, AC-1.5): a soft delete,
 * so "Undo" can bring it back. A regular item stays a regular item: only
 * this trip loses it. A finished trip: `not-current`.
 */
export async function removeItem(tx: Transaction, itemId: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const item = await lockCurrentItem(tx, house.id, idSchema.parse(itemId));
  await refusalsAsShoppingErrors(() => changeItem(tx, item.id, { deleted_at: sql<Date>`now()` }));
}

/**
 * "Undo" after removing an item (AC-1.5). If someone added the same name
 * meanwhile, that item stays and this one can't come back: `name-taken`.
 */
export async function restoreItem(tx: Transaction, itemId: unknown): Promise<TripItem> {
  const { house } = await requireMember(tx);
  const item = await lockCurrentItem(tx, house.id, idSchema.parse(itemId), { deleted: true });
  return refusalsAsShoppingErrors(() => changeItem(tx, item.id, { deleted_at: null }));
}

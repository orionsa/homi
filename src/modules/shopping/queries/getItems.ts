import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { TRIP_ITEM_COLUMNS, toTripItem, type TripItem } from "../items";
import { idSchema } from "../schemas";

/** An item and its list, as they are now; `deleted` for one that was removed. */
export type FoundItem = TripItem & { listId: string; deleted: boolean };

/** The house's items with these ids, in any order (spec 016, AC-2.1). Unknown ones are left out. */
export async function getItems(tx: Transaction, ids: string[]): Promise<FoundItem[]> {
  const { house } = await requireMember(tx);
  const itemIds = idSchema.array().parse(ids);
  if (itemIds.length === 0) return [];
  const rows = await tx
    .selectFrom("shopping.trip_items as item")
    .innerJoin("shopping.trips as trip", "trip.id", "item.trip_id")
    .select(TRIP_ITEM_COLUMNS.map((column) => `item.${column}` as const))
    .select(["trip.list_id", "item.deleted_at"])
    .where("item.id", "in", itemIds)
    .where("item.house_id", "=", house.id)
    .execute();
  return rows.map((row) => ({
    ...toTripItem(row),
    listId: row.list_id,
    deleted: row.deleted_at !== null,
  }));
}

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors, ShoppingError } from "../errors";
import { DEFAULT_GROUP, type GroupKey } from "../groups";
import { currentTripOf, TRIP_ITEM_COLUMNS, toTripItem, type TripItem } from "../items";
import { nameKey } from "../names";
import { addItemSchema } from "../schemas";

export type AddedItem = {
  /** True when the name was on the list already: nothing was added (AC-1.8). */
  existing: boolean;
  item: TripItem;
};

/**
 * Adds an item to a current trip (spec 005, AC-1.2, AC-1.3, AC-1.8; research
 * R3).
 *
 * - From a regular item of the list (a suggestion): its name, group, default
 *   quantity and not-must mark. The name and group given are not used; a
 *   quantity given wins over the default, and "" means none.
 * - A typed name: the group given, else the group that name had last in the
 *   house, else "Other". It isn't linked to a regular item of the same name
 *   (only a picked suggestion is).
 * - A name already on the trip (ignoring case and extra spaces): nothing is
 *   added and the existing item comes back with `existing: true`, also when
 *   two adults add it at the same moment (the database keeps one).
 *
 * A finished trip: `not-current`.
 */
export async function addItem(tx: Transaction, input: unknown): Promise<AddedItem> {
  const { house } = await requireMember(tx);
  const add = addItemSchema.parse(input);
  const trip = await currentTripOf(tx, house.id, add.tripId);

  let values: {
    name: string;
    group_key: GroupKey;
    quantity: string | null;
    is_not_must: boolean;
    regular_item_id: string | null;
  };
  if (add.regularItemId) {
    const regular = await tx
      .selectFrom("shopping.regular_items")
      .select(["id", "name", "group_key", "default_quantity", "is_not_must"])
      .where("id", "=", add.regularItemId)
      .where("house_id", "=", house.id)
      .where("list_id", "=", trip.listId)
      .where("deleted_at", "is", null)
      .executeTakeFirst();
    if (!regular) throw new ShoppingError("not-found");
    values = {
      name: regular.name,
      group_key: regular.group_key as GroupKey,
      quantity: add.quantity !== undefined ? add.quantity : regular.default_quantity,
      is_not_must: regular.is_not_must,
      regular_item_id: regular.id,
    };
  } else {
    values = {
      name: add.name,
      group_key: add.group ?? (await lastGroupOf(tx, house.id, add.name)),
      quantity: add.quantity ?? null,
      is_not_must: false,
      regular_item_id: null,
    };
  }

  return refusalsAsShoppingErrors(async () => {
    // Twice at most: if the item that was in the way is removed before it can
    // be read, the name is free again and the second insert goes through.
    for (let attempt = 0; attempt < 2; attempt++) {
      const added = await tx
        .insertInto("shopping.trip_items")
        .values({
          house_id: house.id,
          trip_id: trip.id,
          ...values,
          note: add.note ?? null,
        })
        // The same name once per trip (index trip_items_name_once): if it's
        // there, or someone adds it at this moment, nothing is added.
        .onConflict((conflict) =>
          conflict.columns(["trip_id", "name_key"]).where("deleted_at", "is", null).doNothing(),
        )
        .returning(TRIP_ITEM_COLUMNS)
        .executeTakeFirst();
      if (added) return { existing: false, item: toTripItem(added) };

      const existing = await tx
        .selectFrom("shopping.trip_items")
        .select(TRIP_ITEM_COLUMNS)
        .where("trip_id", "=", trip.id)
        .where("name_key", "=", nameKey(values.name))
        .where("deleted_at", "is", null)
        .executeTakeFirst();
      if (existing) return { existing: true, item: toTripItem(existing) };
    }
    // Added and removed again by others, twice in a moment: let the person retry.
    throw new ShoppingError("not-current");
  });
}

/** The group a name had the last time it was on a list in this house, or "Other" (AC-1.3). */
async function lastGroupOf(tx: Transaction, houseId: string, name: string): Promise<GroupKey> {
  const last = await tx
    .selectFrom("shopping.trip_items")
    .select("group_key")
    .where("house_id", "=", houseId)
    .where("name_key", "=", nameKey(name))
    .where("deleted_at", "is", null)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(1)
    .executeTakeFirst();
  return (last?.group_key as GroupKey | undefined) ?? DEFAULT_GROUP;
}

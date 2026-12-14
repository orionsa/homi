import type { RawBuilder, Updateable } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import type { ShoppingTripItems } from "@/lib/db/types";

import { ShoppingError } from "./errors";
import type { GroupKey } from "./groups";

/** An item of a trip, as the commands return it (spec 005, data-model.md trip_items). */
export type TripItem = {
  id: string;
  tripId: string;
  name: string;
  group: GroupKey;
  /** Free text, e.g. "2" or "1 kg"; null when none. */
  quantity: string | null;
  note: string | null;
  isNotMust: boolean;
  /** The regular item it came from, if any. */
  regularItemId: string | null;
  carriedOver: boolean;
  checkedAt: Date | null;
  checkedBy: string | null;
  createdAt: Date;
  createdBy: string | null;
};

export const TRIP_ITEM_COLUMNS = [
  "id",
  "trip_id",
  "name",
  "group_key",
  "quantity",
  "note",
  "is_not_must",
  "regular_item_id",
  "carried_over",
  "checked_at",
  "checked_by",
  "created_at",
  "created_by",
] as const;

type TripItemRow = {
  id: string;
  trip_id: string;
  name: string;
  group_key: string;
  quantity: string | null;
  note: string | null;
  is_not_must: boolean;
  regular_item_id: string | null;
  carried_over: boolean;
  checked_at: Date | null;
  checked_by: string | null;
  created_at: Date;
  created_by: string | null;
};

export function toTripItem(row: TripItemRow): TripItem {
  return {
    id: row.id,
    tripId: row.trip_id,
    name: row.name,
    // The database allows only the 12 keys (shopping.group_key).
    group: row.group_key as GroupKey,
    quantity: row.quantity,
    note: row.note,
    isNotMust: row.is_not_must,
    regularItemId: row.regular_item_id,
    carriedOver: row.carried_over,
    checkedAt: row.checked_at,
    checkedBy: row.checked_by,
    createdAt: row.created_at,
    createdBy: row.created_by,
  };
}

/**
 * The caller's house's trip, ready to take changes to its items: it exists,
 * isn't deleted and isn't finished. A finished trip is `not-current` (the
 * list moved on); anything else is `not-found`. The database refuses again
 * if the trip is finished between this check and the change (migration
 * 0015), which the commands turn into `not-current` too.
 */
export async function currentTripOf(
  tx: Transaction,
  houseId: string,
  tripId: string,
): Promise<{ id: string; listId: string }> {
  const trip = await tx
    .selectFrom("shopping.trips")
    .select(["id", "list_id", "finished_at"])
    .where("id", "=", tripId)
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!trip) throw new ShoppingError("not-found");
  if (trip.finished_at !== null) throw new ShoppingError("not-current");
  return { id: trip.id, listId: trip.list_id };
}

/**
 * An item of the caller's house on a current trip, locked until the change
 * commits. `deleted` picks removed items (for "Undo") instead of shown ones.
 */
export async function lockCurrentItem(
  tx: Transaction,
  houseId: string,
  itemId: string,
  { deleted = false }: { deleted?: boolean } = {},
): Promise<TripItem> {
  const row = await tx
    .selectFrom("shopping.trip_items")
    .select(TRIP_ITEM_COLUMNS)
    .where("id", "=", itemId)
    .where("house_id", "=", houseId)
    .where("deleted_at", deleted ? "is not" : "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw new ShoppingError("not-found");
  await currentTripOf(tx, houseId, row.trip_id);
  return toTripItem(row);
}

/** Sets the fields of an item and returns it as it is now. */
export async function changeItem(
  tx: Transaction,
  itemId: string,
  values: Pick<Updateable<ShoppingTripItems>, "quantity" | "note" | "group_key" | "checked_by"> & {
    /** A time, set by the database (`now()`), or null. */
    checked_at?: RawBuilder<Date> | null;
    deleted_at?: RawBuilder<Date> | null;
  },
): Promise<TripItem> {
  const row = await tx
    .updateTable("shopping.trip_items")
    .set(values)
    .where("id", "=", itemId)
    .returning(TRIP_ITEM_COLUMNS)
    .executeTakeFirstOrThrow();
  return toTripItem(row);
}

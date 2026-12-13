import type { Transaction } from "@/lib/db/transaction";

import { refusalsAsShoppingErrors } from "../errors";
import type { TripItem } from "../items";
import { nameKey } from "../names";

/**
 * Starts a recurring list's next trip (spec 005, AC-2.7, SC-004; research
 * R4): the items carried over from the trip just finished, then every
 * regular item of the list in its order. Each regular item and each name is
 * on it once: a carried-over item that is also a regular item (it came from
 * one, or has its name) keeps what was carried over (its quantity and note,
 * as they were still needed), stays marked as carried over, and takes the
 * regular item's current name.
 *
 * The one place a trip starts after the first; `finishTrip` calls it once
 * the old trip is finished (a list has one current trip at a time).
 */
export async function startNextTrip(
  tx: Transaction,
  { houseId, listId, carriedOver }: { houseId: string; listId: string; carriedOver: TripItem[] },
): Promise<string> {
  return refusalsAsShoppingErrors(async () => {
    const { id: tripId } = await tx
      .insertInto("shopping.trips")
      .values({ house_id: houseId, list_id: listId })
      .returning("id")
      .executeTakeFirstOrThrow();

    const regulars = await tx
      .selectFrom("shopping.regular_items")
      .select(["id", "name", "group_key", "default_quantity", "is_not_must"])
      .where("house_id", "=", houseId)
      .where("list_id", "=", listId)
      .where("deleted_at", "is", null)
      .orderBy("sort_order")
      .orderBy("created_at")
      .orderBy("id")
      .execute();

    const regularById = new Map(regulars.map((regular) => [regular.id, regular]));
    const regularByName = new Map(regulars.map((regular) => [nameKey(regular.name), regular]));
    // The regular item a carried-over item stands for: the one it came from,
    // if it's still a regular item, else a regular item of the same name.
    const regularOf = (item: TripItem) =>
      (item.regularItemId ? regularById.get(item.regularItemId) : undefined) ??
      regularByName.get(nameKey(item.name));

    const carried = carriedOver.map((item) => {
      const regular = regularOf(item);
      return {
        house_id: houseId,
        trip_id: tripId,
        // A regular item renamed since keeps its new name from this list on
        // (AC-3.2); what was carried over keeps its quantity and note.
        name: regular?.name ?? item.name,
        group_key: item.group,
        quantity: item.quantity,
        note: item.note,
        is_not_must: item.isNotMust,
        regular_item_id: regular?.id ?? null,
        carried_over: true,
      };
    });
    const carriedRegulars = new Set(carried.map((row) => row.regular_item_id));
    const fromRegulars = regulars
      .filter((regular) => !carriedRegulars.has(regular.id))
      .map((regular) => ({
        house_id: houseId,
        trip_id: tripId,
        name: regular.name,
        group_key: regular.group_key,
        quantity: regular.default_quantity,
        note: null,
        is_not_must: regular.is_not_must,
        regular_item_id: regular.id,
        carried_over: false,
      }));
    // Each name once (as the index trip_items_name_once): the first wins,
    // so what was carried over comes before a regular item of that name.
    const seen = new Set<string>();
    const rows = [...carried, ...fromRegulars].filter((row) => {
      const key = nameKey(row.name);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (rows.length > 0) await tx.insertInto("shopping.trip_items").values(rows).execute();
    return tripId;
  });
}

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { itemLines, readLine } from "@/lib/item-lines";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors, ShoppingError } from "../errors";
import { DEFAULT_GROUP } from "../groups";
import { currentTripOf, TRIP_ITEM_COLUMNS, toTripItem, type TripItem } from "../items";
import { groupsOfNames, namesInUse } from "../known-items";
import { nameKey } from "../names";
import { addItemsSchema, itemNameSchema, MAX_LINES } from "../schemas";

/** `previousQuantity` is what it was before, for "Undo" (spec 016, AC-4.1). */
export type ChangedItem = TripItem & { previousQuantity: string | null };

export type AddedItems = {
  added: TripItem[];
  /** On the list already; the line's quantity replaced theirs. */
  updated: ChangedItem[];
  /** On the list already, and left as they were. */
  unchanged: TripItem[];
};

/** An item to put on the trip; `quantity` is what a line said, or null. */
type Wanted = { key: string; name: string; quantity: string | null };

/**
 * Adds a whole list to a current trip, one item per line, or nothing at all
 * (spec 014, AC-1.3 to AC-1.5, AC-2.1 to AC-2.3, AC-3.1 to AC-3.5; research R2, R3).
 *
 * - A name on several lines is one item, with the last quantity given.
 * - A new item gets the group the house knows for its name. If it's one of
 *   the list's regular items, it also gets that one's spelling, not-must mark
 *   and, when the line has no quantity, its default quantity.
 * - An item already on the trip only gets the line's quantity, if there is one.
 *
 * Refused with nothing changed: `too-many-lines`; `line-too-long`, with the
 * line; and `not-current` for a finished trip. The number of queries is the
 * same however long the list is.
 */
export async function addItems(tx: Transaction, input: unknown): Promise<AddedItems> {
  const { house } = await requireMember(tx);
  const add = addItemsSchema.parse(input);
  // Tidied again here: what the browser sent isn't trusted.
  const lines = add.lines.flatMap(itemLines);
  if (lines.length > MAX_LINES) throw new ShoppingError("too-many-lines");
  if (lines.length === 0) throw new ShoppingError("invalid");
  for (const line of lines) {
    if (!itemNameSchema.safeParse(readLine(line).name).success) {
      throw new ShoppingError("line-too-long", line);
    }
  }

  const trip = await currentTripOf(tx, house.id, add.tripId);
  const wanted = await wantedItems(tx, { houseId: house.id, listId: trip.listId, lines });
  const nameKeys = wanted.map((item) => item.key);
  const names = { houseId: house.id, listId: trip.listId, nameKeys };
  const groups = await groupsOfNames(tx, names);
  const regulars = new Map(
    (
      await tx
        .selectFrom("shopping.regular_items")
        .select(["id", "name", "name_key", "default_quantity", "is_not_must"])
        .where("house_id", "=", house.id)
        .where("list_id", "=", trip.listId)
        .where("name_key", "in", nameKeys)
        .where("deleted_at", "is", null)
        .execute()
    ).map((regular) => [regular.name_key, regular]),
  );

  return refusalsAsShoppingErrors(async () => {
    const result: AddedItems = { added: [], updated: [], unchanged: [] };
    // Twice at most, as addItem: if an item that was in the way is removed
    // before it can be read, its name is free again.
    let left = wanted;
    for (let attempt = 0; attempt < 2 && left.length > 0; attempt++) {
      const added = await tx
        .insertInto("shopping.trip_items")
        .values(
          left.map((item) => {
            const regular = regulars.get(item.key);
            return {
              house_id: house.id,
              trip_id: trip.id,
              name: regular?.name ?? item.name,
              group_key: groups.get(item.key) ?? DEFAULT_GROUP,
              quantity: item.quantity ?? regular?.default_quantity ?? null,
              is_not_must: regular?.is_not_must ?? false,
              regular_item_id: regular?.id ?? null,
            };
          }),
        )
        // The same name once per trip (index trip_items_name_once).
        .onConflict((conflict) =>
          conflict.columns(["trip_id", "name_key"]).where("deleted_at", "is", null).doNothing(),
        )
        .returning(TRIP_ITEM_COLUMNS)
        .execute();
      result.added.push(...added.map(toTripItem));
      left = without(left, result.added);

      const existing = await changeQuantities(tx, house.id, trip.id, left);
      result.updated.push(...existing.updated);
      result.unchanged.push(...existing.unchanged);
      left = without(left, [...existing.updated, ...existing.unchanged]);
    }
    // Added and removed again by others, twice in a moment: let the person retry.
    if (left.length > 0) throw new ShoppingError("not-current");
    return result;
  });
}

/**
 * The items the lines ask for, each name once. A number is the quantity,
 * unless the whole line is a name the house uses and the rest of it isn't
 * ("7 up"; AC-1.5).
 *
 * In the order of their keys: two adults adding overlapping lists at the same
 * moment then wait for each other in the same order, never in a circle.
 */
async function wantedItems(
  tx: Transaction,
  { houseId, listId, lines }: { houseId: string; listId: string; lines: string[] },
): Promise<Wanted[]> {
  const read = lines.map((line) => ({ line, ...readLine(line) }));
  const inUse = await namesInUse(tx, {
    houseId,
    listId,
    nameKeys: read
      .filter((each) => each.quantity !== null)
      .flatMap((each) => [nameKey(each.line), nameKey(each.name)]),
  });
  const wanted = new Map<string, Wanted>();
  for (const { line, name, quantity } of read) {
    const isWholeName = quantity !== null && inUse.has(nameKey(line)) && !inUse.has(nameKey(name));
    const item = isWholeName ? { name: line, quantity: null } : { name, quantity };
    const key = nameKey(item.name);
    const earlier = wanted.get(key);
    wanted.set(key, {
      key,
      name: earlier?.name ?? itemNameSchema.parse(item.name),
      quantity: item.quantity ?? earlier?.quantity ?? null,
    });
  }
  return [...wanted.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** Gives the items already on the trip the quantities the lines have for them. */
async function changeQuantities(
  tx: Transaction,
  houseId: string,
  tripId: string,
  wanted: Wanted[],
): Promise<{ updated: ChangedItem[]; unchanged: TripItem[] }> {
  if (wanted.length === 0) return { updated: [], unchanged: [] };
  const quantities = new Map(wanted.map((item) => [item.key, item.quantity]));
  const existing = (
    await tx
      .selectFrom("shopping.trip_items")
      .select(TRIP_ITEM_COLUMNS)
      .where("house_id", "=", houseId)
      .where("trip_id", "=", tripId)
      .where("name_key", "in", [...quantities.keys()])
      .where("deleted_at", "is", null)
      .orderBy("name_key")
      .forUpdate()
      .execute()
  ).map(toTripItem);

  const changes = existing.flatMap((item) => {
    const quantity = quantities.get(nameKey(item.name)) ?? null;
    return quantity !== null && quantity !== item.quantity ? [{ id: item.id, quantity }] : [];
  });
  if (changes.length === 0) return { updated: [], unchanged: existing };

  const rows = sql.join(changes.map(({ id, quantity }) => sql`(${id}::uuid, ${quantity}::text)`));
  await sql`
    update shopping.trip_items as i set quantity = change.quantity
    from (values ${rows}) as change (id, quantity)
    where i.id = change.id and i.house_id = ${houseId}`.execute(tx);
  const newQuantity = new Map(changes.map(({ id, quantity }) => [id, quantity]));
  return {
    updated: existing
      .filter((item) => newQuantity.has(item.id))
      .map((item) => ({
        ...item,
        quantity: newQuantity.get(item.id)!,
        previousQuantity: item.quantity,
      })),
    unchanged: existing.filter((item) => !newQuantity.has(item.id)),
  };
}

/** The wanted items whose names aren't among these. */
function without(wanted: Wanted[], done: TripItem[]): Wanted[] {
  const keys = new Set(done.map((item) => nameKey(item.name)));
  return wanted.filter((item) => !keys.has(item.key));
}

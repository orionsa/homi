import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors, ShoppingError } from "../errors";
import { idSchema, orderSchema, saveRegularItemSchema } from "../schemas";

/**
 * A recurring list's regular items (spec 005, AC-3.1, AC-3.2): what every
 * new list of it starts with. Changes apply from the next list on
 * (`next-trip.ts`); the current list is never touched here. A name is
 * unique in its list ignoring case and spaces (regular_items_name_once:
 * `name-taken`).
 */

/** An undeleted recurring list of the caller's house. */
async function recurringListOf(tx: Transaction, houseId: string, listId: string): Promise<void> {
  const list = await tx
    .selectFrom("shopping.lists")
    .select("id")
    .where("id", "=", listId)
    .where("house_id", "=", houseId)
    .where("kind", "=", "recurring")
    .where("deleted_at", "is", null)
    // Shared: several item changes may run together, but not beside deleting
    // the list, which would leave a live item under a deleted list.
    .forShare()
    .executeTakeFirst();
  if (!list) throw new ShoppingError("not-found");
}

/** Adds a regular item, last in the list's order, or changes one. Returns its id. */
export async function saveRegularItem(tx: Transaction, input: unknown): Promise<string> {
  const { house } = await requireMember(tx);
  const item = saveRegularItemSchema.parse(input);
  await recurringListOf(tx, house.id, item.listId);
  const values = {
    name: item.name,
    group_key: item.group,
    ...(item.isNotMust !== undefined ? { is_not_must: item.isNotMust } : {}),
    ...(item.defaultQuantity !== undefined ? { default_quantity: item.defaultQuantity } : {}),
  };
  return refusalsAsShoppingErrors(async () => {
    if (item.regularItemId) {
      const changed = await tx
        .updateTable("shopping.regular_items")
        .set(values)
        .where("id", "=", item.regularItemId)
        .where("list_id", "=", item.listId)
        .where("house_id", "=", house.id)
        .where("deleted_at", "is", null)
        .returning("id")
        .executeTakeFirst();
      if (!changed) throw new ShoppingError("not-found");
      return changed.id;
    }
    const { last } = await tx
      .selectFrom("shopping.regular_items")
      .select(sql<number>`coalesce(max(sort_order), 0)`.as("last"))
      .where("list_id", "=", item.listId)
      .executeTakeFirstOrThrow();
    const { id } = await tx
      .insertInto("shopping.regular_items")
      .values({
        house_id: house.id,
        list_id: item.listId,
        ...values,
        sort_order: Number(last) + 1,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return id;
  });
}

/** Removes a regular item (a soft delete); lists already started keep theirs. */
export async function removeRegularItem(tx: Transaction, regularItemId: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const id = idSchema.parse(regularItemId);
  const removed = await tx
    .updateTable("shopping.regular_items")
    .set({ deleted_at: sql<Date>`now()` })
    .where("id", "=", id)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .returning("id")
    .executeTakeFirst();
  if (!removed) throw new ShoppingError("not-found");
}

/** Puts a list's regular items in the order given: exactly its items, each once (AC-3.1). */
export async function reorderRegularItems(
  tx: Transaction,
  listId: unknown,
  regularItemIds: unknown,
): Promise<void> {
  const { house } = await requireMember(tx);
  const list = idSchema.parse(listId);
  const order = orderSchema.parse(regularItemIds);
  await recurringListOf(tx, house.id, list);
  const items = await tx
    .selectFrom("shopping.regular_items")
    .select("id")
    .where("list_id", "=", list)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .forUpdate()
    .execute();
  const known = new Set(items.map((item) => item.id));
  if (order.length !== known.size || !order.every((id) => known.has(id))) {
    throw new ShoppingError("invalid");
  }
  for (const [index, id] of order.entries()) {
    await tx
      .updateTable("shopping.regular_items")
      .set({ sort_order: index + 1 })
      .where("id", "=", id)
      .execute();
  }
}

/**
 * Moves a regular item one place up (-1) or down (1) in its list (AC-3.1).
 * The items are locked before the order is read, so two moves at once happen
 * one after the other. At an end, nothing moves.
 */
export async function moveRegularItem(
  tx: Transaction,
  listId: unknown,
  regularItemId: unknown,
  by: -1 | 1,
): Promise<void> {
  const { house } = await requireMember(tx);
  const list = idSchema.parse(listId);
  const id = idSchema.parse(regularItemId);
  await recurringListOf(tx, house.id, list);
  const items = await tx
    .selectFrom("shopping.regular_items")
    .select("id")
    .where("list_id", "=", list)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .orderBy("sort_order")
    .orderBy("created_at")
    .orderBy("id")
    .forUpdate()
    .execute();
  const ids = items.map((item) => item.id);
  const from = ids.indexOf(id);
  if (from === -1) throw new ShoppingError("not-found");
  const to = from + by;
  if (to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to]!, ids[from]!];
  for (const [index, each] of ids.entries()) {
    await tx
      .updateTable("shopping.regular_items")
      .set({ sort_order: index + 1 })
      .where("id", "=", each)
      .execute();
  }
}

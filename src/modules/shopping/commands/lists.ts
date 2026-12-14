import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { listCategories } from "@/modules/finance";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors, ShoppingError } from "../errors";
import { createListSchema, idSchema, orderSchema, updateListSchema } from "../schemas";

/**
 * The house's recurring lists (spec 005, AC-3.4–3.6, AC-4.4;
 * contracts/shopping-module.md). Names are unique in the house ignoring case
 * and spaces (the database's lists_name_once: `name-taken`). A list's
 * category is one of the house's visible money categories; a change applies
 * to trips finished from then on, since a trip takes its category when it's
 * finished (AC-3.5).
 */

/** A visible category of the caller's house, or `not-found`. */
export async function assertVisibleCategory(tx: Transaction, categoryId: string): Promise<void> {
  const categories = await listCategories(tx);
  if (!categories.some((category) => category.id === categoryId)) {
    throw new ShoppingError("not-found");
  }
}

/** An undeleted list of the caller's house, locked for the change. */
async function lockList(tx: Transaction, houseId: string, listId: unknown, deleted = false) {
  const id = idSchema.parse(listId);
  const list = await tx
    .selectFrom("shopping.lists")
    .select(["id", "kind", "is_main", "category_id", "deleted_at"])
    .where("id", "=", id)
    .where("house_id", "=", houseId)
    .where("deleted_at", deleted ? "is not" : "is", null)
    .where("archived_at", "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!list) throw new ShoppingError("not-found");
  return list;
}

/** Adds a recurring list, last in the order, with its first, empty trip (AC-3.4). */
export async function createList(tx: Transaction, input: unknown): Promise<string> {
  const { house } = await requireMember(tx);
  const list = createListSchema.parse(input);
  await assertVisibleCategory(tx, list.categoryId);
  return refusalsAsShoppingErrors(async () => {
    const { last } = await tx
      .selectFrom("shopping.lists")
      .select(sql<number>`coalesce(max(sort_order), 0)`.as("last"))
      .where("house_id", "=", house.id)
      .where("kind", "=", "recurring")
      .executeTakeFirstOrThrow();
    const { id } = await tx
      .insertInto("shopping.lists")
      .values({
        house_id: house.id,
        kind: "recurring",
        name: list.name,
        category_id: list.categoryId,
        sort_order: Number(last) + 1,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await tx.insertInto("shopping.trips").values({ house_id: house.id, list_id: id }).execute();
    return id;
  });
}

/** Renames a recurring list (Supermarket too) or changes its category (AC-3.5). */
export async function updateList(tx: Transaction, input: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const change = updateListSchema.parse(input);
  const list = await lockList(tx, house.id, change.listId);
  if (list.kind !== "recurring") throw new ShoppingError("not-found");
  // Only Supermarket may go without a name (its translated one shows).
  if (change.name === null && !list.is_main) throw new ShoppingError("invalid");
  // A new category must be visible; the list's own one keeps working even
  // when hidden (spec edge cases), so a form sending it back is fine.
  if (change.categoryId !== undefined && change.categoryId !== list.category_id) {
    await assertVisibleCategory(tx, change.categoryId);
  }
  if (change.name === undefined && change.categoryId === undefined) return;
  await refusalsAsShoppingErrors(() =>
    tx
      .updateTable("shopping.lists")
      .set({
        ...(change.name !== undefined ? { name: change.name } : {}),
        ...(change.categoryId !== undefined ? { category_id: change.categoryId } : {}),
      })
      .where("id", "=", list.id)
      .execute(),
  );
}

/**
 * Puts the recurring lists other than Supermarket in the order given
 * (AC-3.5); Supermarket always shows first. The ids must be exactly those
 * lists, each once.
 */
export async function reorderLists(tx: Transaction, listIds: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const order = orderSchema.parse(listIds);
  const lists = await tx
    .selectFrom("shopping.lists")
    .select("id")
    .where("house_id", "=", house.id)
    .where("kind", "=", "recurring")
    .where("is_main", "=", false)
    .where("deleted_at", "is", null)
    .forUpdate()
    .execute();
  const known = new Set(lists.map((list) => list.id));
  if (order.length !== known.size || !order.every((id) => known.has(id))) {
    throw new ShoppingError("invalid");
  }
  for (const [index, id] of order.entries()) {
    await tx
      .updateTable("shopping.lists")
      .set({ sort_order: index + 1 })
      .where("id", "=", id)
      .execute();
  }
}

/**
 * Moves a recurring list other than Supermarket one place up (-1) or down
 * (1) in the order (AC-3.5). The lists are locked before the order is read,
 * so two moves at once happen one after the other. At an end, nothing moves.
 */
export async function moveList(tx: Transaction, listId: unknown, by: -1 | 1): Promise<void> {
  const { house } = await requireMember(tx);
  const id = idSchema.parse(listId);
  const lists = await tx
    .selectFrom("shopping.lists")
    .select("id")
    .where("house_id", "=", house.id)
    .where("kind", "=", "recurring")
    .where("is_main", "=", false)
    .where("deleted_at", "is", null)
    .orderBy("sort_order")
    .orderBy("created_at")
    .orderBy("id")
    .forUpdate()
    .execute();
  const ids = lists.map((list) => list.id);
  const from = ids.indexOf(id);
  if (from === -1) throw new ShoppingError("not-found");
  const to = from + by;
  if (to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to]!, ids[from]!];
  for (const [index, each] of ids.entries()) {
    await tx
      .updateTable("shopping.lists")
      .set({ sort_order: index + 1 })
      .where("id", "=", each)
      .execute();
  }
}

/**
 * Deletes a list other than Supermarket (`main-list`), recurring or quick
 * (AC-3.6, AC-4.4): the list, its current trip and its regular items go
 * together, marked with the same moment, so `restoreList` brings back
 * exactly those. Past trips and their expenses stay.
 */
export async function deleteList(tx: Transaction, listId: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const list = await lockList(tx, house.id, listId);
  if (list.is_main) throw new ShoppingError("main-list");
  // now() is the transaction's moment: the same in each statement.
  await refusalsAsShoppingErrors(async () => {
    await tx
      .updateTable("shopping.lists")
      .set({ deleted_at: sql<Date>`now()` })
      .where("id", "=", list.id)
      .execute();
    await tx
      .updateTable("shopping.trips")
      .set({ deleted_at: sql<Date>`now()` })
      .where("list_id", "=", list.id)
      .where("finished_at", "is", null)
      .where("deleted_at", "is", null)
      .execute();
    await tx
      .updateTable("shopping.regular_items")
      .set({ deleted_at: sql<Date>`now()` })
      .where("list_id", "=", list.id)
      .where("deleted_at", "is", null)
      .execute();
  });
}

/**
 * Brings a deleted list back from "Deleted" (AC-3.6, AC-4.4), with the
 * current trip and regular items deleted with it, unchanged. Its name may
 * have been taken by another list meanwhile: `name-taken`.
 */
export async function restoreList(tx: Transaction, listId: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const list = await lockList(tx, house.id, listId, true);
  // Compared in the database: a moment read into JavaScript loses its microseconds.
  const deletedWithList = sql<Date>`(select deleted_at from shopping.lists where id = ${list.id})`;
  await refusalsAsShoppingErrors(async () => {
    await tx
      .updateTable("shopping.trips")
      .set({ deleted_at: null })
      .where("list_id", "=", list.id)
      .where("deleted_at", "=", deletedWithList)
      .execute();
    await tx
      .updateTable("shopping.regular_items")
      .set({ deleted_at: null })
      .where("list_id", "=", list.id)
      .where("deleted_at", "=", deletedWithList)
      .execute();
    // The list last: until now its moment marks what was deleted with it.
    await tx
      .updateTable("shopping.lists")
      .set({ deleted_at: null })
      .where("id", "=", list.id)
      .execute();
  });
}

/**
 * After money deletes a category (research R6): the lists that used it
 * follow their expenses to `toId`, or have no category when nothing was
 * moved (the finish form then asks for one). Deleted lists follow too, so
 * one restored later doesn't point at a deleted category. Called by money's
 * delete-category action right after `finance.deleteCategory`, in the same
 * transaction.
 */
export async function moveListsToCategory(
  tx: Transaction,
  fromId: unknown,
  toId: unknown,
): Promise<void> {
  const { house } = await requireMember(tx);
  const from = idSchema.parse(fromId);
  const to = toId === undefined || toId === null || toId === "" ? null : idSchema.parse(toId);
  if (to !== null) {
    // Another of the house's categories, still there (hidden is fine): never
    // the one deleted, another house's, or a made-up id.
    const categories = await listCategories(tx, { includeHidden: true });
    if (to === from || !categories.some((category) => category.id === to)) {
      throw new ShoppingError("not-found");
    }
  }
  await refusalsAsShoppingErrors(() =>
    tx
      .updateTable("shopping.lists")
      .set({ category_id: to })
      .where("house_id", "=", house.id)
      .where("category_id", "=", from)
      .execute(),
  );
}

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { checkBudgetAlerts } from "../budget-alerts";
import { requireMember } from "../current";
import { defaultCategoryKeyNamed } from "../default-names";
import { FinanceError, refusalsAsFinanceErrors } from "../errors";
import {
  CATEGORY_COLOR_COUNT,
  createCategorySchema,
  idSchema,
  updateCategorySchema,
} from "../schemas";

/**
 * The house's categories (spec 003, User Story 7; research R11): its own
 * names (shown the same in both languages), an emoji and a colour each, in
 * the house's order; hidden ones aren't offered; deleting one in use moves
 * what's in it first.
 */

async function categoryOf(tx: Transaction, houseId: string, id: string, deleted = false) {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const row = await tx
    .selectFrom("finance.categories")
    .select(["id", "default_key", "deleted_at"])
    .where("id", "=", parsed.data)
    .where("house_id", "=", houseId)
    .forUpdate()
    .executeTakeFirst();
  if (!row || (row.deleted_at !== null) !== deleted) throw new FinanceError("not-found");
  return row;
}

/**
 * The name to store: null when a default category takes back its own
 * default name (shown translated again); `name-taken` for another default
 * category's name in either language, or another category's name ignoring
 * case.
 */
async function nameToStore(
  tx: Transaction,
  houseId: string,
  name: string,
  self: { id: string; default_key: string | null } | null,
): Promise<string | null> {
  const defaultKey = defaultCategoryKeyNamed(name);
  if (defaultKey !== null) {
    if (self?.default_key === defaultKey) return null;
    throw new FinanceError("name-taken");
  }
  const clash = await tx
    .selectFrom("finance.categories")
    .select("id")
    .where("house_id", "=", houseId)
    .where(sql<boolean>`lower(name) = lower(${name})`)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (clash && clash.id !== self?.id) throw new FinanceError("name-taken");
  return name;
}

/**
 * The colours the house's categories have (not deleted; hidden ones too),
 * locking them so two people adding at once can't both take the last one.
 */
async function coloursInUse(tx: Transaction, houseId: string): Promise<number[]> {
  const rows = await tx
    .selectFrom("finance.categories")
    .select("color")
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    .forUpdate()
    .execute();
  return rows.map((row) => row.color);
}

/**
 * Adds a category at the end of the house's order (AC-7.2). Each category
 * has a colour of its own (decision #91): `color-taken` for a colour another
 * category has, and `too-many-categories` once all 24 are used.
 */
export async function createCategory(tx: Transaction, input: unknown): Promise<string> {
  const { house } = await requireMember(tx);
  const category = createCategorySchema.parse(input);
  const name = await nameToStore(tx, house.id, category.name, null);
  const used = await coloursInUse(tx, house.id);
  if (used.length >= CATEGORY_COLOR_COUNT) throw new FinanceError("too-many-categories");
  if (used.includes(category.color)) throw new FinanceError("color-taken");
  return refusalsAsFinanceErrors(() =>
    insertCategory(tx, house.id, { name, emoji: category.emoji, color: category.color }),
  );
}

/** Saves a checked category at the end of the house's order. */
async function insertCategory(
  tx: Transaction,
  houseId: string,
  category: { name: string | null; emoji: string; color: number },
): Promise<string> {
  const { next } = await tx
    .selectFrom("finance.categories")
    .select(sql<number>`coalesce(max(sort_order), 0)::int + 1`.as("next"))
    .where("house_id", "=", houseId)
    .executeTakeFirstOrThrow();
  const { id } = await tx
    .insertInto("finance.categories")
    .values({ house_id: houseId, ...category, sort_order: next })
    .returning("id")
    .executeTakeFirstOrThrow();
  return id;
}

/** What a category gets until someone picks an emoji for it. */
const NEW_EMOJI = "🏷️";

/**
 * Adds categories by name alone, for an import (spec 015, AC-2.3): each gets
 * the first free colour and a plain emoji, which can be changed later.
 *
 * @returns their ids, in the names' order
 */
export async function addCategoriesNamed(
  tx: Transaction,
  houseId: string,
  names: readonly string[],
): Promise<string[]> {
  if (names.length === 0) return [];
  // Once to wait for anyone else adding categories now, and again to see
  // theirs: a query that waited still shows the house as it was before.
  await coloursInUse(tx, houseId);
  const used = await coloursInUse(tx, houseId);
  if (used.length + names.length > CATEGORY_COLOR_COUNT) {
    throw new FinanceError("too-many-categories");
  }
  const ids: string[] = [];
  for (const typed of names) {
    const name = await nameToStore(tx, houseId, typed, null);
    let color = 1;
    while (used.includes(color)) color += 1;
    used.push(color);
    ids.push(await insertCategory(tx, houseId, { name, emoji: NEW_EMOJI, color }));
  }
  return ids;
}

/** Renames a category or changes its emoji or colour (AC-7.2), for everyone, everywhere. */
export async function updateCategory(tx: Transaction, id: string, input: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const change = updateCategorySchema.parse(input);
  const current = await categoryOf(tx, house.id, id);
  const name =
    change.name === undefined ? undefined : await nameToStore(tx, house.id, change.name, current);
  await refusalsAsFinanceErrors(() =>
    tx
      .updateTable("finance.categories")
      .set({
        ...(name !== undefined ? { name } : {}),
        ...(change.emoji !== undefined ? { emoji: change.emoji } : {}),
        ...(change.color !== undefined ? { color: change.color } : {}),
      })
      .where("id", "=", current.id)
      .execute(),
  );
}

/**
 * Puts the house's categories in a new order (AC-7.3): the ids of all of
 * them (not deleted), first to last. Pickers and ties in totals follow it.
 */
export async function reorderCategories(tx: Transaction, ids: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const order = idSchema.array().max(200).parse(ids);
  const current = await tx
    .selectFrom("finance.categories")
    .select("id")
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .forUpdate()
    .execute();
  const known = new Set(current.map((row) => row.id));
  if (
    order.length !== known.size ||
    new Set(order).size !== order.length ||
    order.some((id) => !known.has(id))
  ) {
    throw new FinanceError("invalid");
  }
  for (const [index, id] of order.entries()) {
    await tx
      .updateTable("finance.categories")
      .set({ sort_order: index + 1 })
      .where("id", "=", id)
      .execute();
  }
}

/** Hides a category from pickers, or shows it again (AC-7.4); it stays on what uses it and in totals. */
export async function setCategoryHidden(
  tx: Transaction,
  id: string,
  hidden: boolean,
): Promise<void> {
  const { house } = await requireMember(tx);
  const current = await categoryOf(tx, house.id, id);
  await tx.updateTable("finance.categories").set({ hidden }).where("id", "=", current.id).execute();
}

/** Whether a category has expenses (deleted ones too), bill versions or a bill payment's change in it. */
async function usedBy(tx: Transaction, categoryId: string): Promise<boolean> {
  for (const table of [
    "finance.expenses",
    "finance.recurring_expense_versions",
    "finance.recurring_periods",
  ] as const) {
    const row = await tx
      .selectFrom(table)
      .select("id")
      .where("category_id", "=", categoryId)
      .executeTakeFirst();
    if (row) return true;
  }
  return false;
}

/** Whether deleting this category needs somewhere to move what's in it (AC-7.5). */
export async function isCategoryInUse(tx: Transaction, id: string): Promise<boolean> {
  const { house } = await requireMember(tx);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const row = await tx
    .selectFrom("finance.categories")
    .select("id")
    .where("id", "=", parsed.data)
    .where("house_id", "=", house.id)
    .executeTakeFirst();
  if (!row) throw new FinanceError("not-found");
  return usedBy(tx, row.id);
}

/**
 * Deletes a category (AC-7.5). One with expenses (deleted ones too), bill
 * versions or a bill payment's own change in it needs `moveTo`, another of
 * the house's categories: everything is moved there first, each move an
 * ordinary audited change, then the category is deleted, all in one
 * transaction. Without `moveTo` that's `category-in-use`.
 */
export async function deleteCategory(tx: Transaction, id: string, moveTo?: string): Promise<void> {
  const { house } = await requireMember(tx);
  const current = await categoryOf(tx, house.id, id);
  const inUse = await usedBy(tx, current.id);
  if (inUse) {
    if (moveTo === undefined || moveTo === "") throw new FinanceError("category-in-use");
    const target = await categoryOf(tx, house.id, moveTo);
    if (target.id === current.id) throw new FinanceError("invalid");
    for (const table of [
      "finance.expenses",
      "finance.recurring_expense_versions",
      "finance.recurring_periods",
    ] as const) {
      await tx
        .updateTable(table)
        .set({ category_id: target.id })
        .where("category_id", "=", current.id)
        .execute();
    }
    // Spec 009 (research R3): the category the expenses moved to may now be over.
    await checkBudgetAlerts(tx, [target.id]);
  }
  await tx
    .updateTable("finance.categories")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", current.id)
    .execute();
}

/**
 * Brings a deleted category back (AC-7.5); `name-taken` if its name is in use
 * now. If another category took its colour meanwhile, it comes back with the
 * first free one (decision #91); with all 24 used, `too-many-categories`.
 */
export async function restoreCategory(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const current = await categoryOf(tx, house.id, id, true);
  const used = await coloursInUse(tx, house.id);
  if (used.length >= CATEGORY_COLOR_COUNT) throw new FinanceError("too-many-categories");
  const { color } = await tx
    .selectFrom("finance.categories")
    .select("color")
    .where("id", "=", current.id)
    .executeTakeFirstOrThrow();
  let free = color;
  for (let next = 1; used.includes(free); next += 1) free = next;
  await refusalsAsFinanceErrors(() =>
    tx
      .updateTable("finance.categories")
      .set({ deleted_at: null, color: free })
      .where("id", "=", current.id)
      .execute(),
  );
}

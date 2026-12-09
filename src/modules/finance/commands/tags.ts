import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { FinanceError, refusalsAsFinanceErrors } from "../errors";
import { idSchema, tagNameSchema } from "../schemas";

/**
 * Tags (spec 003, User Story 6; research R11): the house's list of names
 * for trips and projects, unique ignoring upper and lower case, on any
 * number of expenses.
 */

/** The house's tag with this name, ignoring case, if any (deleted ones aside). */
async function findByName(tx: Transaction, houseId: string, name: string) {
  return tx
    .selectFrom("finance.tags")
    .select(["id", "archived_at"])
    .where("house_id", "=", houseId)
    .where(sql<boolean>`lower(name) = lower(${name})`)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
}

/**
 * Creates a tag (AC-6.1). Typing an existing name in another case picks the
 * existing tag instead (an archived one comes back from the archive).
 *
 * @returns the tag's id
 */
export async function createTag(tx: Transaction, name: unknown): Promise<string> {
  const { house } = await requireMember(tx);
  const clean = tagNameSchema.parse(name);
  const existing = await findByName(tx, house.id, clean);
  if (existing) {
    if (existing.archived_at !== null) {
      await tx
        .updateTable("finance.tags")
        .set({ archived_at: null })
        .where("id", "=", existing.id)
        .execute();
    }
    return existing.id;
  }
  return refusalsAsFinanceErrors(async () => {
    const { id } = await tx
      .insertInto("finance.tags")
      .values({ house_id: house.id, name: clean })
      .returning("id")
      .executeTakeFirstOrThrow();
    return id;
  });
}

async function tagOf(tx: Transaction, houseId: string, id: string, deleted = false) {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const row = await tx
    .selectFrom("finance.tags")
    .select(["id", "deleted_at"])
    .where("id", "=", parsed.data)
    .where("house_id", "=", houseId)
    .forUpdate()
    .executeTakeFirst();
  if (!row || (row.deleted_at !== null) !== deleted) throw new FinanceError("not-found");
  return row.id;
}

/** Renames a tag (AC-6.5); the name stays unique ignoring case (`name-taken`). */
export async function renameTag(tx: Transaction, id: string, name: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const tagId = await tagOf(tx, house.id, id);
  const clean = tagNameSchema.parse(name);
  const existing = await findByName(tx, house.id, clean);
  if (existing && existing.id !== tagId) throw new FinanceError("name-taken");
  await refusalsAsFinanceErrors(() =>
    tx.updateTable("finance.tags").set({ name: clean }).where("id", "=", tagId).execute(),
  );
}

/** Archives a tag (AC-6.6): no longer suggested, but stays on its expenses. */
export async function archiveTag(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const tagId = await tagOf(tx, house.id, id);
  await tx
    .updateTable("finance.tags")
    .set({ archived_at: sql`now()` })
    .where("id", "=", tagId)
    .execute();
}

/** Takes a tag out of the archive (AC-6.6). */
export async function unarchiveTag(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const tagId = await tagOf(tx, house.id, id);
  await tx.updateTable("finance.tags").set({ archived_at: null }).where("id", "=", tagId).execute();
}

/**
 * Deletes a tag (AC-6.7). A tag on any expense that isn't deleted can't be
 * deleted (`tag-in-use`; archive it instead). "Deleted" can bring it back.
 */
export async function deleteTag(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const tagId = await tagOf(tx, house.id, id);
  const used = await tx
    .selectFrom("finance.expense_tags as t")
    .innerJoin("finance.expenses as e", "e.id", "t.expense_id")
    .select("t.id")
    .where("t.tag_id", "=", tagId)
    .where("t.deleted_at", "is", null)
    .where("e.deleted_at", "is", null)
    .executeTakeFirst();
  if (used) throw new FinanceError("tag-in-use");
  await tx
    .updateTable("finance.tags")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", tagId)
    .execute();
}

/** Brings a deleted tag back (`name-taken` if another tag has its name now). */
export async function restoreTag(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const tagId = await tagOf(tx, house.id, id, true);
  await refusalsAsFinanceErrors(() =>
    tx.updateTable("finance.tags").set({ deleted_at: null }).where("id", "=", tagId).execute(),
  );
}

/**
 * Sets an expense's tags (AC-6.2): links no longer wanted are soft-deleted,
 * new ones added. Any tag of the house that isn't deleted, archived ones
 * included (an archived tag stays on its expenses).
 */
export async function writeExpenseTags(
  tx: Transaction,
  houseId: string,
  expenseId: string,
  tagIds: readonly string[],
): Promise<void> {
  if (tagIds.length > 0) {
    const found = await tx
      .selectFrom("finance.tags")
      .select("id")
      .where("house_id", "=", houseId)
      .where("id", "in", [...tagIds])
      .where("deleted_at", "is", null)
      .execute();
    if (found.length !== tagIds.length) throw new FinanceError("invalid");
  }
  const current = await tx
    .selectFrom("finance.expense_tags")
    .select(["id", "tag_id"])
    .where("expense_id", "=", expenseId)
    .where("deleted_at", "is", null)
    .execute();
  const wanted = new Set(tagIds);
  const gone = current.filter((row) => !wanted.has(row.tag_id)).map((row) => row.id);
  if (gone.length > 0) {
    await tx
      .updateTable("finance.expense_tags")
      .set({ deleted_at: sql`now()` })
      .where("id", "in", gone)
      .execute();
  }
  const kept = new Set(current.map((row) => row.tag_id));
  const added = tagIds.filter((id) => !kept.has(id));
  if (added.length > 0) {
    await tx
      .insertInto("finance.expense_tags")
      .values(added.map((tag_id) => ({ house_id: houseId, expense_id: expenseId, tag_id })))
      .execute();
  }
}

/** Sets an expense's tags (AC-6.2), also on an expense that came from a bill. */
export async function setExpenseTags(
  tx: Transaction,
  expenseId: string,
  tagIds: unknown,
): Promise<void> {
  const { house } = await requireMember(tx);
  const id = idSchema.safeParse(expenseId);
  if (!id.success) throw new FinanceError("not-found");
  const tags = idSchema.array().max(50).parse(tagIds);
  const expense = await tx
    .selectFrom("finance.expenses")
    .select("id")
    .where("id", "=", id.data)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!expense) throw new FinanceError("not-found");
  await writeExpenseTags(tx, house.id, expense.id, [...new Set(tags)]);
}

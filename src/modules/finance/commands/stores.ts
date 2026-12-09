import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { FinanceError, refusalsAsFinanceErrors } from "../errors";
import { idSchema, storeNameSchema } from "../schemas";

/**
 * Stores (spec 003, AC-7.6; research R11): the places the house buys from,
 * added while entering an expense, renamed and hidden in money settings.
 * Names are unique in the house ignoring upper and lower case.
 */

async function findByName(tx: Transaction, houseId: string, name: string) {
  return tx
    .selectFrom("finance.stores")
    .select(["id", "hidden"])
    .where("house_id", "=", houseId)
    .where(sql<boolean>`lower(name) = lower(${name})`)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
}

/**
 * Adds a store (AC-7.6). A name the house already has in another case picks
 * that store instead (a hidden one is shown again).
 *
 * @returns the store's id
 */
export async function createStore(tx: Transaction, name: unknown): Promise<string> {
  const { house } = await requireMember(tx);
  const clean = storeNameSchema.parse(name);
  const existing = await findByName(tx, house.id, clean);
  if (existing) {
    if (existing.hidden) {
      await tx
        .updateTable("finance.stores")
        .set({ hidden: false })
        .where("id", "=", existing.id)
        .execute();
    }
    return existing.id;
  }
  return refusalsAsFinanceErrors(async () => {
    const { id } = await tx
      .insertInto("finance.stores")
      .values({ house_id: house.id, name: clean })
      .returning("id")
      .executeTakeFirstOrThrow();
    return id;
  });
}

async function storeOf(tx: Transaction, houseId: string, id: string): Promise<string> {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const row = await tx
    .selectFrom("finance.stores")
    .select("id")
    .where("id", "=", parsed.data)
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) throw new FinanceError("not-found");
  return row.id;
}

/** Renames a store (AC-7.6); `name-taken` for another store's name, ignoring case. */
export async function renameStore(tx: Transaction, id: string, name: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const storeId = await storeOf(tx, house.id, id);
  const clean = storeNameSchema.parse(name);
  const existing = await findByName(tx, house.id, clean);
  if (existing && existing.id !== storeId) throw new FinanceError("name-taken");
  await refusalsAsFinanceErrors(() =>
    tx.updateTable("finance.stores").set({ name: clean }).where("id", "=", storeId).execute(),
  );
}

/** Hides a store from suggestions, or shows it again (AC-7.6); it stays on its expenses. */
export async function setStoreHidden(tx: Transaction, id: string, hidden: boolean): Promise<void> {
  const { house } = await requireMember(tx);
  const storeId = await storeOf(tx, house.id, id);
  await tx.updateTable("finance.stores").set({ hidden }).where("id", "=", storeId).execute();
}

/** The store chosen for an expense must be one of the house's, not deleted. */
export async function assertStoreInHouse(
  tx: Transaction,
  houseId: string,
  storeId: string,
): Promise<void> {
  await storeOf(tx, houseId, storeId).catch(() => {
    throw new FinanceError("invalid");
  });
}

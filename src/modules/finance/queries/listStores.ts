import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";

export type Store = { id: string; name: string; hidden: boolean };

/**
 * The house's stores (spec 003, AC-7.6), by name: for the store field
 * (hidden ones left out) and for money settings (all of them).
 */
export async function listStores(
  tx: Transaction,
  options: { includeHidden?: boolean } = {},
): Promise<Store[]> {
  const { house } = await requireMember(tx);
  let query = tx
    .selectFrom("finance.stores")
    .select(["id", "name", "hidden"])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .orderBy(sql`lower(name)`);
  if (!options.includeHidden) query = query.where("hidden", "=", false);
  return query.execute();
}

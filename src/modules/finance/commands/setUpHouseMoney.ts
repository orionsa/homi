import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsFinanceErrors } from "../errors";

/**
 * Gives the caller's house its money basics (spec 003, AC-7.1; research R11):
 * today, the 14 default categories, through the database's
 * `finance.add_default_categories`, which does nothing when the house already
 * has categories. The new-house action calls it right after
 * `identity.createHouse`, in the same transaction.
 */
export async function setUpHouseMoney(tx: Transaction): Promise<void> {
  const { house } = await requireMember(tx);
  await refusalsAsFinanceErrors(() =>
    sql`select finance.add_default_categories(${house.id}::uuid)`.execute(tx),
  );
}

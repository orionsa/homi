import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { findDefaultCategory } from "@/modules/finance";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors } from "../errors";

/**
 * Gives the caller's house its Supermarket list and first, empty trip (spec
 * 005, AC-3.7; research R6), with money's Supermarket category when the house
 * has one. The database's `shopping.add_main_list` does nothing when the
 * house already has its Supermarket list. The new-house action calls this
 * right after `finance.setUpHouseMoney`, in the same transaction.
 */
export async function setUpHouseShopping(tx: Transaction): Promise<void> {
  const { house } = await requireMember(tx);
  const category = await findDefaultCategory(tx, "supermarket");
  await refusalsAsShoppingErrors(() =>
    sql`select shopping.add_main_list(${house.id}::uuid, ${category}::uuid)`.execute(tx),
  );
}

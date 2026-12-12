import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import type { DefaultCategoryKey } from "../schemas";

/**
 * The id of the caller's house's undeleted category with this default key,
 * or null when the house deleted it (spec 005, research R6: the Supermarket
 * list takes the `supermarket` category). A hidden category still counts:
 * it keeps working for what already uses it (spec 003, AC-7.4).
 */
export async function findDefaultCategory(
  tx: Transaction,
  key: DefaultCategoryKey,
): Promise<string | null> {
  const { house } = await requireMember(tx);
  const row = await tx
    .selectFrom("finance.categories")
    .select("id")
    .where("house_id", "=", house.id)
    .where("default_key", "=", key)
    .where(notDeleted("deleted_at"))
    .executeTakeFirst();
  return row?.id ?? null;
}

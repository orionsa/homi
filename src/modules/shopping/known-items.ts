import type { Transaction } from "@/lib/db/transaction";

import { DEFAULT_GROUP, type GroupKey } from "./groups";

/**
 * The group the house uses for each name (spec 014, AC-2.4; research R4), for
 * many names at once. `nameKeys` are from `nameKey`; the answer has every one
 * of them.
 *
 * 1. The group of the list's regular item of that name, unless it's "Other".
 * 2. Else the group of the newest item of that name on any of the house's
 *    lists that isn't under "Other". Removed items count too, so removing an
 *    item doesn't lose its group.
 * 3. Else "Other".
 *
 * "Other" means nobody has given the name a group, so it never hides one that
 * somebody did give.
 */
export async function groupsOfNames(
  tx: Transaction,
  { houseId, listId, nameKeys }: { houseId: string; listId: string; nameKeys: string[] },
): Promise<Map<string, GroupKey>> {
  const groups = new Map<string, GroupKey>(nameKeys.map((key) => [key, DEFAULT_GROUP]));
  if (nameKeys.length === 0) return groups;

  const fromItems = await tx
    .selectFrom("shopping.trip_items")
    .distinctOn("name_key")
    .select(["name_key", "group_key"])
    .where("house_id", "=", houseId)
    .where("name_key", "in", nameKeys)
    .where("group_key", "!=", DEFAULT_GROUP)
    .orderBy("name_key")
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .execute();
  const fromRegulars = await tx
    .selectFrom("shopping.regular_items")
    .select(["name_key", "group_key"])
    .where("house_id", "=", houseId)
    .where("list_id", "=", listId)
    .where("name_key", "in", nameKeys)
    .where("group_key", "!=", DEFAULT_GROUP)
    .where("deleted_at", "is", null)
    .execute();

  // The regular items last: theirs wins.
  for (const row of [...fromItems, ...fromRegulars]) {
    // The database allows only the 12 keys (shopping.group_key).
    if (row.name_key !== null) groups.set(row.name_key, row.group_key as GroupKey);
  }
  return groups;
}

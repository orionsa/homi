import type { Transaction } from "@/lib/db/transaction";

import { idSchema } from "../schemas";

/**
 * Members' names, and whether each is a former member, for notifications'
 * text (spec 008, research R6; AC-6.2). Unlike `getMemberLabels`, it doesn't
 * need a signed-in person, so the sender job can use it. In a person's
 * transaction the house rule still limits it to their own house. Ids not
 * found (another house's, or an erased member) are left out: the text then
 * says "deleted member".
 */
export async function getMemberNames(
  tx: Transaction,
  memberIds: readonly string[],
): Promise<Map<string, { name: string; former: boolean }>> {
  const ids = idSchema
    .array()
    .max(500)
    .parse([...new Set(memberIds)]);
  const names = new Map<string, { name: string; former: boolean }>();
  if (ids.length === 0) return names;
  const rows = await tx
    .selectFrom("identity.members")
    .select(["id", "display_name", "removed_at", "deleted_at"])
    .where("id", "in", ids)
    .execute();
  for (const row of rows) {
    names.set(row.id, {
      name: row.display_name,
      former: row.removed_at !== null || row.deleted_at !== null,
    });
  }
  return names;
}

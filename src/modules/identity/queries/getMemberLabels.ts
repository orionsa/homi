import type { Transaction } from "@/lib/db/transaction";

import { idSchema } from "../schemas";
import { getCurrentMember } from "./getCurrentMember";

export type MemberLabel = {
  name: string;
  photoPath: string | null;
  color: number;
  /** Removed or left: history shows them as "former member" (AC-3.7). */
  former: boolean;
};

/**
 * How history shows the members it names (spec 002, AC-3.7): for each id of
 * a member of the caller's house, their name, photo and colour, and whether
 * they're a former member. Removed members are included, so their records
 * keep a name. Ids of other houses, or unknown ids, are left out.
 */
export async function getMemberLabels(
  tx: Transaction,
  memberIds: readonly string[],
): Promise<Map<string, MemberLabel>> {
  const ids = idSchema
    .array()
    .max(500)
    .parse([...new Set(memberIds)]);
  const labels = new Map<string, MemberLabel>();
  const current = await getCurrentMember(tx);
  if (!current || ids.length === 0) return labels;
  const rows = await tx
    .selectFrom("identity.members")
    .select(["id", "display_name", "photo_path", "color", "removed_at", "deleted_at"])
    .where("house_id", "=", current.house.id)
    .where("id", "in", ids)
    .execute();
  for (const row of rows) {
    labels.set(row.id, {
      name: row.display_name,
      photoPath: row.photo_path,
      color: row.color,
      former: row.removed_at !== null || row.deleted_at !== null,
    });
  }
  return labels;
}

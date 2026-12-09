import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { idSchema } from "../schemas";

/**
 * The ids of a house's active members (not removed, not deleted), for other
 * modules that must know who still belongs: finance's income job adds no
 * income for someone who left (spec 003, research R8). In a user
 * transaction it only ever sees the caller's own house; scheduled jobs see
 * every house.
 */
export async function listActiveMemberIds(tx: Transaction, houseId: string): Promise<Set<string>> {
  const house = idSchema.parse(houseId);
  const rows = await tx
    .selectFrom("identity.members")
    .select("id")
    .where("house_id", "=", house)
    .where("removed_at", "is", null)
    .where(notDeleted())
    .execute();
  return new Set(rows.map((row) => row.id));
}

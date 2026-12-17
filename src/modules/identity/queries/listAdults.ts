import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { idSchema } from "../schemas";

/**
 * The ids of a house's active adults (spec 008, contracts/notifications-module.md;
 * AC-3.11): admins and adults with a login, not removed, not deleted, in a
 * house that isn't deleted. Kids (no login) and guests (no member) are never
 * among them. The people notifications may go to.
 *
 * In a user transaction it only ever sees the caller's own house; scheduled
 * jobs see every house.
 */
export async function listAdults(tx: Transaction, houseId: string): Promise<string[]> {
  const house = idSchema.parse(houseId);
  const rows = await tx
    .selectFrom("identity.members as m")
    .innerJoin("identity.houses as h", "h.id", "m.house_id")
    .select("m.id")
    .where("m.house_id", "=", house)
    .where("m.role", "in", ["admin", "adult"])
    .where("m.user_id", "is not", null)
    .where("m.removed_at", "is", null)
    .where(notDeleted("m.deleted_at"))
    .where(notDeleted("h.deleted_at"))
    .orderBy("m.id")
    .execute();
  return rows.map((row) => row.id);
}

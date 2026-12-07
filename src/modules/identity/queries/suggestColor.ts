import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { getCurrentMember } from "./getCurrentMember";

/**
 * A member colour to preselect (spec 002 edge case "duplicate colours";
 * research R12): the lowest-numbered colour no active member of the house
 * uses, or colour 1 when all 12 are taken or the person has no house yet.
 */
export async function suggestColor(tx: Transaction): Promise<number> {
  const current = await getCurrentMember(tx);
  if (!current) return 1;
  const rows = await tx
    .selectFrom("identity.members")
    .select("color")
    .where("house_id", "=", current.house.id)
    .where("removed_at", "is", null)
    .where(notDeleted())
    .execute();
  const used = new Set(rows.map((row) => row.color));
  for (let color = 1; color <= 12; color += 1) {
    if (!used.has(color)) return color;
  }
  return 1;
}

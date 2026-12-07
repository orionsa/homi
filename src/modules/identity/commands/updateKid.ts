import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { getCurrentMember } from "../queries/getCurrentMember";
import { idSchema, updateKidSchema } from "../schemas";

/**
 * Changes a kid's name, colour or birth date (spec 002, AC-3.4, AC-4.5).
 * Admins only (the database's rule too); anything that isn't an active kid
 * of the admin's house is "not-allowed".
 */
export async function updateKid(tx: Transaction, memberId: string, input: unknown): Promise<void> {
  const id = idSchema.parse(memberId);
  const kid = updateKidSchema.parse(input);
  const current = await getCurrentMember(tx);
  if (!current || current.member.role !== "admin") throw new IdentityError("not-allowed");
  const result = await refusalsAsIdentityErrors(() =>
    tx
      .updateTable("identity.members")
      .set({
        ...(kid.displayName !== undefined ? { display_name: kid.displayName } : {}),
        ...(kid.color !== undefined ? { color: kid.color } : {}),
        ...(kid.birthDate !== undefined ? { birth_date: kid.birthDate } : {}),
      })
      .where("id", "=", id)
      .where("house_id", "=", current.house.id)
      .where("role", "=", "kid")
      .where("removed_at", "is", null)
      .where(notDeleted())
      .executeTakeFirst(),
  );
  if (result.numUpdatedRows === 0n) throw new IdentityError("not-allowed");
}

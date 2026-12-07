import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { getCurrentMember } from "../queries/getCurrentMember";
import { idSchema, loginRoleSchema } from "../schemas";

/**
 * Makes an adult admin, or an admin adult (spec 002, AC-3.5, FR-012). Admins
 * only, never on themselves, never on kids. It applies on the person's next
 * request: every request reads the role afresh. The database refuses leaving
 * the house without an admin ("last-admin", AC-3.6), even when two admins act
 * at the same moment.
 */
export async function changeRole(tx: Transaction, memberId: string, role: string): Promise<void> {
  const id = idSchema.parse(memberId);
  const newRole = loginRoleSchema.parse(role);
  const current = await getCurrentMember(tx);
  if (!current || current.member.role !== "admin" || current.member.id === id) {
    throw new IdentityError("not-allowed");
  }
  const result = await refusalsAsIdentityErrors(() =>
    tx
      .updateTable("identity.members")
      .set({ role: newRole })
      .where("id", "=", id)
      .where("house_id", "=", current.house.id)
      .where("role", "in", ["admin", "adult"])
      .where("removed_at", "is", null)
      .where(notDeleted())
      .executeTakeFirst(),
  );
  if (result.numUpdatedRows === 0n) throw new IdentityError("not-allowed");
}

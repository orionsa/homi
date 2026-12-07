import { sql } from "kysely";

import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { getCurrentMember } from "../queries/getCurrentMember";
import { idSchema } from "../schemas";

/**
 * Removes a member from the admin's house (spec 002, AC-3.7, AC-3.8,
 * FR-014): an adult, an admin or a kid. Nothing they made is deleted; history
 * shows them as "former member", and a removed person with a login loses
 * access at once. Admins only, and not themselves (they leave instead). The
 * database keeps at least one admin ("last-admin", AC-3.6).
 */
export async function removeMember(tx: Transaction, memberId: string): Promise<void> {
  const id = idSchema.parse(memberId);
  const current = await getCurrentMember(tx);
  if (!current || current.member.role !== "admin" || current.member.id === id) {
    throw new IdentityError("not-allowed");
  }
  const result = await refusalsAsIdentityErrors(() =>
    tx
      .updateTable("identity.members")
      .set({ removed_at: sql<Date>`now()`, removed_reason: "removed" })
      .where("id", "=", id)
      .where("house_id", "=", current.house.id)
      .where("removed_at", "is", null)
      .where(notDeleted())
      .executeTakeFirst(),
  );
  if (result.numUpdatedRows === 0n) throw new IdentityError("not-allowed");
}

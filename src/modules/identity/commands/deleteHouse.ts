import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { getCurrentMember } from "../queries/getCurrentMember";

/**
 * Deletes the admin's house after they typed its name exactly (spec 002,
 * AC-5.1, AC-5.2, FR-020, FR-021). A soft delete: the house and everything in
 * it are hidden from everyone and kept; its members are removed with it
 * (migration 0009), so they land on the create-or-join screen, and its links
 * stop working. Admins only ("not-allowed"); a name that doesn't match is
 * "name-mismatch". Restorable for 30 days by its admins.
 */
export async function deleteHouse(tx: Transaction, typedName: string): Promise<void> {
  const current = await getCurrentMember(tx);
  if (!current || current.member.role !== "admin") throw new IdentityError("not-allowed");
  if (typeof typedName !== "string" || typedName.trim() !== current.house.name) {
    throw new IdentityError("name-mismatch");
  }
  await refusalsAsIdentityErrors(() =>
    tx
      .updateTable("identity.houses")
      .set({ deleted_at: sql<Date>`now()` })
      .where("id", "=", current.house.id)
      .where("deleted_at", "is", null)
      .executeTakeFirstOrThrow(),
  );
}

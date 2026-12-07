import { sql } from "kysely";

import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { getCurrentMember } from "../queries/getCurrentMember";
import { idSchema } from "../schemas";

/**
 * Cancels a pending invite link of the admin's house (spec 002, AC-3.2,
 * FR-006); it stops working at once. Admins only. A link that was already
 * used, cancelled or expired (or isn't this house's) is "invite-invalid".
 */
export async function cancelInvite(tx: Transaction, inviteId: string): Promise<void> {
  const id = idSchema.parse(inviteId);
  const current = await getCurrentMember(tx);
  if (!current || current.member.role !== "admin") throw new IdentityError("not-allowed");
  const result = await refusalsAsIdentityErrors(() =>
    tx
      .updateTable("identity.invites")
      .set({ cancelled_at: sql<Date>`now()` })
      .where("id", "=", id)
      .where("house_id", "=", current.house.id)
      .where("used_at", "is", null)
      .where("cancelled_at", "is", null)
      .where("expires_at", ">", sql<Date>`now()`)
      .where(notDeleted())
      .executeTakeFirst(),
  );
  if (result.numUpdatedRows === 0n) throw new IdentityError("invite-invalid");
}

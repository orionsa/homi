import { sql } from "kysely";

import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { IdentityError } from "../errors";
import { getCurrentMember } from "./getCurrentMember";

export type PendingInvite = {
  id: string;
  /** The admin who made the link, or null if they've since been removed. */
  createdByName: string | null;
  createdAt: Date;
  expiresAt: Date;
};

/**
 * The house's links that still work: not used, cancelled or expired (spec
 * 002, AC-3.2), newest first, with who made each and when it expires. Admins
 * only (AC-6.1); the database shows invites to admins only as well.
 */
export async function listPendingInvites(tx: Transaction): Promise<PendingInvite[]> {
  const current = await getCurrentMember(tx);
  if (!current || current.member.role !== "admin") throw new IdentityError("not-allowed");
  const rows = await tx
    .selectFrom("identity.invites as i")
    .leftJoin("identity.members as m", (join) =>
      join.onRef("m.id", "=", "i.created_by").on("m.removed_at", "is", null),
    )
    .select([
      "i.id",
      "m.display_name as createdByName",
      "i.created_at as createdAt",
      "i.expires_at as expiresAt",
    ])
    .where("i.house_id", "=", current.house.id)
    .where("i.used_at", "is", null)
    .where("i.cancelled_at", "is", null)
    .where("i.expires_at", ">", sql<Date>`now()`)
    .where(notDeleted("i.deleted_at"))
    .orderBy("i.created_at", "desc")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    createdByName: row.createdByName,
    createdAt: new Date(row.createdAt),
    expiresAt: new Date(row.expiresAt),
  }));
}

import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { hashInviteToken, makeInviteToken } from "../invite-token";
import { getCurrentMember } from "../queries/getCurrentMember";

/**
 * Makes a new invite link for the admin's house (spec 002, AC-3.1, FR-006):
 * single-use, valid for 7 days. Returns the token once; only its hash is
 * stored. Admins only (the database's rule; anyone else gets "not-allowed").
 */
export async function createInvite(tx: Transaction): Promise<{ token: string; expiresAt: Date }> {
  const current = await getCurrentMember(tx);
  if (!current || current.member.role !== "admin") throw new IdentityError("not-allowed");
  const token = makeInviteToken();
  const row = await refusalsAsIdentityErrors(() =>
    tx
      .insertInto("identity.invites")
      .values({ house_id: current.house.id, token_hash: hashInviteToken(token) })
      .returning("expires_at")
      .executeTakeFirstOrThrow(),
  );
  return { token, expiresAt: new Date(row.expires_at) };
}

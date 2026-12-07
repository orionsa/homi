import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { getCurrentMember } from "../queries/getCurrentMember";

/**
 * The signed-in member leaves their house (spec 002, AC-3.9): removed as in
 * AC-3.7, with the reason "left". The database refuses it for the only member
 * with a login ("only-login", FR-015: they delete the house instead) and for
 * the last admin ("last-admin", AC-3.6: make someone else admin first).
 */
export async function leaveHouse(tx: Transaction): Promise<void> {
  const current = await getCurrentMember(tx);
  if (!current) throw new IdentityError("not-allowed");
  await refusalsAsIdentityErrors(() =>
    tx
      .updateTable("identity.members")
      .set({ removed_at: sql<Date>`now()`, removed_reason: "left" })
      .where("id", "=", current.member.id)
      .executeTakeFirstOrThrow(),
  );
}

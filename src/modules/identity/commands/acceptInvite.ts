import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { hashInviteToken, isInviteTokenShape } from "../invite-token";
import { acceptInviteSchema } from "../schemas";

/**
 * Joins the link's house as an adult and uses the link up (spec 002, AC-2.3,
 * FR-007). The database function checks everything in one step and locks the
 * link, so of two people joining at once only the first gets in (AC-2.6;
 * identity.accept_invite, research R2). Refusals come back as IdentityError:
 * "already-in-house" for a member of any house (AC-2.5), and "invite-invalid"
 * for every link that doesn't work, whatever the reason (AC-2.4, FR-008).
 */
export async function acceptInvite(
  tx: Transaction,
  token: string,
  input: unknown,
): Promise<{ houseId: string; memberId: string }> {
  const joiner = acceptInviteSchema.parse(input);
  // A malformed token is just another link that doesn't work, but the
  // one-house rule comes first, as in the database function.
  const hash = hashInviteToken(isInviteTokenShape(token) ? token : "");
  const result = await refusalsAsIdentityErrors(() =>
    sql<{ member_id: string }>`
      select identity.accept_invite(
        ${hash}, ${joiner.displayName}, ${joiner.color}::smallint) as member_id`.execute(tx),
  );
  const memberId = result.rows[0]?.member_id;
  if (!memberId) throw new IdentityError("invite-invalid");
  const member = await tx
    .selectFrom("identity.members")
    .select("house_id")
    .where("id", "=", memberId)
    .executeTakeFirstOrThrow();
  return { houseId: member.house_id, memberId };
}

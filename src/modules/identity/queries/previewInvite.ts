import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { hashInviteToken, isInviteTokenShape } from "../invite-token";

export type InvitePreview = {
  houseName: string;
  emoji: string | null;
  inviterName: string | null;
};

/**
 * What an invite link shows before joining (spec 002, AC-2.2): the house's
 * name and emoji and the name of the member who made the link, nothing else.
 * Null for every link that doesn't work, whatever the reason: expired,
 * cancelled, used, its house deleted, or unknown (AC-2.4, FR-008). The token
 * is hashed first; the database never sees it (research R5).
 */
export async function previewInvite(tx: Transaction, token: string): Promise<InvitePreview | null> {
  if (!isInviteTokenShape(token)) return null;
  const result = await sql<{
    house_name: string;
    house_emoji: string | null;
    inviter_name: string | null;
  }>`select house_name, house_emoji, inviter_name
     from identity.invite_preview(${hashInviteToken(token)})`.execute(tx);
  const row = result.rows[0];
  if (!row) return null;
  return { houseName: row.house_name, emoji: row.house_emoji, inviterName: row.inviter_name };
}

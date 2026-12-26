import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../../current";
import { GoogleError, refusalsAsGoogleErrors } from "../../errors";
import { seal } from "../../rules/token-crypto";
import { connectGrantSchema, type ConnectGrant } from "../../schemas";

/**
 * Saves the caller's connection to their Google Calendar (spec 013, AC-1.2;
 * research R2), with Google's lasting token encrypted for this connection
 * alone. The same account again keeps its connection and calendar, and gets
 * the new token. Another account ends the old connection as `replaced`.
 *
 * The database does both steps, one member at a time (migration 0045): first
 * it says which connection the token is for, then it saves the two together.
 * The export's connection is a different table, and isn't touched (AC-6.5).
 */
export async function connectCalendar(
  tx: Transaction,
  grant: ConnectGrant,
  tokenKey: Buffer,
): Promise<void> {
  const parsed = connectGrantSchema.safeParse(grant);
  // Not Zod's own error: it could quote the token.
  if (!parsed.success) throw new GoogleError("invalid");
  const { email, refreshToken } = parsed.data;
  const { member } = await requireAdult(tx);

  await refusalsAsGoogleErrors(async () => {
    const found = await sql<{ id: string }>`
      select google.calendar_connection_for(${email}) as id`.execute(tx);
    const connectionId = found.rows[0]!.id;
    const secret = seal(refreshToken, tokenKey, {
      purpose: "calendar",
      connectionId,
      memberId: member.id,
    });
    await sql`select google.connect_calendar(${connectionId}::uuid, ${email}, ${secret}::bytea)`.execute(
      tx,
    );
  });
}

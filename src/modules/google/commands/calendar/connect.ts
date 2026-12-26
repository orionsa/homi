import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../../current";
import { GoogleError, refusalsAsGoogleErrors } from "../../errors";
import { withdrawCalendarStopped } from "../../notify";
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

  const connectionId = await refusalsAsGoogleErrors(async () => {
    const found = await sql<{ id: string }>`
      select google.calendar_connection_for(${email}) as id`.execute(tx);
    const { id } = found.rows[0]!;
    const secret = seal(refreshToken, tokenKey, {
      purpose: "calendar",
      connectionId: id,
      memberId: member.id,
    });
    await sql`select google.connect_calendar(${id}::uuid, ${email}, ${secret}::bytea)`.execute(tx);
    return id;
  });

  // "Stopped updating" no longer applies, if it's still waiting to be sent.
  const told = await tx
    .selectFrom("google.calendar_connections")
    .select("id")
    .where("member_id", "=", member.id)
    .where("ended_reason", "in", ["access_lost", "calendar_gone"])
    .orderBy("ended_at", "desc")
    .limit(1)
    .execute();
  for (const id of [connectionId, ...told.map((row) => row.id)]) {
    await withdrawCalendarStopped(tx, id);
  }
}

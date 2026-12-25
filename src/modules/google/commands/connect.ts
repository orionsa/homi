import { randomUUID } from "node:crypto";

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../current";
import { GoogleError, refusalsAsGoogleErrors } from "../errors";
import { seal } from "../rules/token-crypto";
import { driveGrantSchema, type DriveGrant } from "../schemas";

/**
 * Saves the caller's connection to their Google Drive (spec 011, AC-1.2),
 * with Google's lasting token encrypted for this connection alone (research
 * R4). Connecting while connected ends the old connection first.
 */
export async function connectDrive(
  tx: Transaction,
  grant: DriveGrant,
  tokenKey: Buffer,
): Promise<void> {
  const parsed = driveGrantSchema.safeParse(grant);
  // Not Zod's own error: it could quote the token.
  if (!parsed.success) throw new GoogleError("invalid");
  const { email, refreshToken } = parsed.data;
  const { member, house } = await requireAdult(tx);

  await refusalsAsGoogleErrors(async () => {
    await endOwnConnection(tx, member.id);
    const connectionId = randomUUID();
    await tx
      .insertInto("google.drive_connections")
      .values({
        id: connectionId,
        house_id: house.id,
        member_id: member.id,
        google_email: email,
      })
      .execute();
    await saveToken(
      tx,
      connectionId,
      seal(refreshToken, tokenKey, { connectionId, memberId: member.id }),
    );
  });
}

/**
 * Ends the caller's active connection, if there is one: its token is emptied
 * and "Keep it up to date" goes off. The spreadsheets stay in their Drive.
 */
async function endOwnConnection(tx: Transaction, memberId: string): Promise<void> {
  const ended = await tx
    .updateTable("google.drive_connections")
    .set({ ended_at: sql<Date>`now()`, ended_reason: "disconnected" })
    .where("member_id", "=", memberId)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    .returning("id")
    .execute();
  for (const { id } of ended) await saveToken(tx, id, null);
  await tx
    .updateTable("google.spreadsheets")
    .set({ keep_up_to_date: false })
    .where("member_id", "=", memberId)
    .where("keep_up_to_date", "=", true)
    .execute();
}

/** The signed-in role can't touch the token table; this function is the only way in. */
async function saveToken(
  tx: Transaction,
  connectionId: string,
  secret: Buffer | null,
): Promise<void> {
  await sql`select google.save_drive_token(${connectionId}::uuid, ${secret}::bytea)`.execute(tx);
}

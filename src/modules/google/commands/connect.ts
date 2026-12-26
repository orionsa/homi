import { randomUUID } from "node:crypto";

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../current";
import { GoogleError, refusalsAsGoogleErrors } from "../errors";
import { seal } from "../rules/token-crypto";
import { connectGrantSchema, type ConnectGrant } from "../schemas";
import { lockSpreadsheets } from "./runs";

/**
 * Saves the caller's connection to their Google Drive (spec 011, AC-1.2),
 * with Google's lasting token encrypted for this connection alone (research
 * R4). Connecting while connected ends the old connection first.
 */
export async function connectDrive(
  tx: Transaction,
  grant: ConnectGrant,
  tokenKey: Buffer,
): Promise<void> {
  const parsed = connectGrantSchema.safeParse(grant);
  // Not Zod's own error: it could quote the token.
  if (!parsed.success) throw new GoogleError("invalid");
  const { email, refreshToken } = parsed.data;
  const { member, house } = await requireAdult(tx);

  await refusalsAsGoogleErrors(async () => {
    await endOwnConnection(tx, member.id, "disconnected");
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
      seal(refreshToken, tokenKey, { purpose: "drive", connectionId, memberId: member.id }),
    );
  });
}

/**
 * Ends the caller's active connection, if there is one: its token is emptied
 * and "Keep it up to date" goes off. The spreadsheets stay in their Drive.
 * With `only`, a connection made since then is left alone.
 *
 * Spreadsheets first, then the token, then the connection: the order of
 * `google.release_member` and of saving an export, so two of them at the
 * same moment wait for each other instead of blocking one another.
 */
export async function endOwnConnection(
  tx: Transaction,
  memberId: string,
  reason: "disconnected" | "access_lost",
  only?: string,
): Promise<void> {
  const active = await tx
    .selectFrom("google.drive_connections")
    .select("id")
    .where("member_id", "=", memberId)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    .$if(only !== undefined, (query) => query.where("id", "=", only!))
    .executeTakeFirst();
  if (!active) return;
  await lockSpreadsheets(tx, memberId);
  await tx
    .updateTable("google.spreadsheets")
    .set({ keep_up_to_date: false })
    .where("connection_id", "=", active.id)
    .where("keep_up_to_date", "=", true)
    .execute();
  await saveToken(tx, active.id, null);
  await tx
    .updateTable("google.drive_connections")
    .set({ ended_at: sql<Date>`now()`, ended_reason: reason })
    .where("id", "=", active.id)
    .where("ended_at", "is", null)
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

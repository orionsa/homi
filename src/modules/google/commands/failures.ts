import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../current";
import { tellCopyFailed } from "../notify";
import { afterFailure, type GoogleFailure } from "../rules/failure";
import { STALE_RUN } from "../rules/run";
import { endOwnConnection } from "./connect";
import { lockSpreadsheets } from "./runs";

/** What a failure does to the spreadsheet that's kept up to date (spec 011, research R9). */

/**
 * What a failed night does to the copy (AC-4.1–4.3): stop it, forget the
 * access, or count the night, and tell the adult when it's time. All in the
 * caller's transaction, so nobody is told of what wasn't saved. A copy that
 * was turned off meanwhile is left alone.
 */
export async function countFailure(
  tx: Transaction,
  spreadsheetId: string,
  failure: GoogleFailure,
  now: Date,
): Promise<void> {
  const { member, house } = await requireAdult(tx);
  await lockSpreadsheets(tx, member.id);
  const kept = await tx
    .selectFrom("google.spreadsheets")
    .select(["connection_id", "failed_nights"])
    .where("id", "=", spreadsheetId)
    .where("member_id", "=", member.id)
    .where("keep_up_to_date", "=", true)
    .executeTakeFirst();
  if (!kept) return;
  const after = afterFailure(failure, kept.failed_nights);
  await tx
    .updateTable("google.spreadsheets")
    .set({
      last_result: after.result,
      failed_nights: after.failedNights,
      ...(after.stop ? { keep_up_to_date: false, stopped_at: now } : {}),
    })
    .where("id", "=", spreadsheetId)
    .execute();
  if (after.endConnection) {
    await endOwnConnection(tx, member.id, "access_lost", kept.connection_id);
  }
  if (after.notify) {
    const about = { houseId: house.id, memberId: member.id, spreadsheetId, result: after.result };
    await tellCopyFailed(tx, about, now);
  }
}

/**
 * Closes the caller's runs that were cut off (a crash, the time limit), so
 * they can't block the next one for good. They couldn't say so themselves,
 * so a refresh among them counts as a failed night now: a copy that never
 * gets there doesn't fail silently (SC-004).
 */
export async function closeCutOffRuns(tx: Transaction, memberId: string, now: Date): Promise<void> {
  await lockSpreadsheets(tx, memberId);
  const closed = await tx
    .updateTable("google.export_runs")
    .set({ result: "failed", error_code: "cut_off", finished_at: sql<Date>`now()` })
    .where("member_id", "=", memberId)
    .where("result", "=", "running")
    .where("started_at", "<=", sql<Date>`now() - ${STALE_RUN}::interval`)
    .returning(["kind", "spreadsheet_id"])
    .execute();
  for (const { kind, spreadsheet_id } of closed) {
    if (kind === "refresh" && spreadsheet_id) {
      await countFailure(tx, spreadsheet_id, "temporary", now);
    }
  }
}

/**
 * "Export now" found that Google no longer lets Homi in: the connection it
 * used ends, and if a spreadsheet was kept up to date there, that stops and
 * the adult is told, just as when the nightly refresh finds it (AC-4.2).
 */
export async function loseAccess(
  tx: Transaction,
  memberId: string,
  connectionId: string,
  now: Date,
): Promise<void> {
  await lockSpreadsheets(tx, memberId);
  const kept = await tx
    .selectFrom("google.spreadsheets")
    .select("id")
    .where("member_id", "=", memberId)
    .where("connection_id", "=", connectionId)
    .where("keep_up_to_date", "=", true)
    .executeTakeFirst();
  if (kept) await countFailure(tx, kept.id, "access_lost", now);
  else await endOwnConnection(tx, memberId, "access_lost", connectionId);
}

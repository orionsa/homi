import { sql } from "kysely";

import type { Database } from "@/lib/db/client";
import {
  withUserSnapshot,
  withUserTransaction,
  type SignedInUser,
  type Transaction,
} from "@/lib/db/transaction";
import { log } from "@/lib/log";
import type { Language } from "@/modules/identity";

import type { GoogleClient } from "../client/google-client";
import { requireAdult } from "../current";
import { GoogleError, isGoogleError } from "../errors";
import { withdrawCopyFailed } from "../notify";
import { open } from "../rules/token-crypto";
import { closeCutOffRuns, loseAccess } from "./failures";
import { activeConnection, moneyRange, readMoney, type MoneySource } from "./read-money";
import { failureCode, isAccessLost, lockSpreadsheets, startRun } from "./runs";

/**
 * "Export now" (spec 011, User Stories 1 and 2; research R8), in two steps:
 * `startExport` saves a run and answers at once, and `runExport` does the
 * work after the response.
 */

/** Checks that an export can start, and saves its run as going. Returns the run's id. */
export async function startExport(tx: Transaction): Promise<string> {
  const { member, house } = await requireAdult(tx);
  if (!(await activeConnection(tx, member.id))) throw new GoogleError("not_connected");
  await requireExportable(tx, house.timeZone);

  await closeCutOffRuns(tx, member.id, new Date());
  return startRun(tx, { memberId: member.id, houseId: house.id, kind: "export" });
}

/**
 * Does a started export, as the adult who started it, in transactions of its
 * own: read everything, ask Google with none open, save the result. It never
 * throws; how it went is on the run.
 *
 * A spreadsheet that Google made but Homi couldn't record goes to the
 * Drive's trash, so none is left that looks complete (AC-1.8).
 */
export async function runExport(
  db: Database,
  runId: string,
  user: SignedInUser,
  client: GoogleClient,
  tokenKey: Buffer,
): Promise<void> {
  let connectionId: string | undefined;
  let accessToken: string | undefined;
  let fileId: string | undefined;
  try {
    const source = await withUserSnapshot(user, (tx) => readForExport(tx, runId), db);
    connectionId = source.connectionId;
    accessToken = await client.accessToken(
      open(source.secret, tokenKey, { purpose: "drive", connectionId, memberId: source.memberId }),
    );
    // Disconnected, left or removed while Google was answering: no new spreadsheet (AC-6.3).
    await withUserTransaction(user, (tx) => requireStillConnected(tx, source.connectionId), db);
    ({ fileId } = await client.createSpreadsheet(accessToken, source.workbook));
    const made = { ...source, fileId };
    await withUserTransaction(user, (tx) => recordSpreadsheet(tx, runId, made), db);
  } catch (error) {
    const outcome = await recordFailure(db, runId, user, connectionId, error);
    // "unknown" stays: the spreadsheet is complete, and may be the one on the screen.
    if (accessToken && fileId && outcome === "not_saved") await trash(client, accessToken, fileId);
  }
}

type ExportSource = MoneySource & { language: Language };

/** Everything the export needs, all from the same moment. */
async function readForExport(tx: Transaction, runId: string): Promise<ExportSource> {
  const current = await requireAdult(tx);
  const { member, house } = current;
  const run = await tx
    .selectFrom("google.export_runs")
    .select("id")
    .where("id", "=", runId)
    .where("member_id", "=", member.id)
    .where("result", "=", "running")
    .executeTakeFirst();
  if (!run) throw new GoogleError("not_allowed");
  await requireExportable(tx, house.timeZone);
  const { language } = member;
  // For the About tab: the new spreadsheet takes the setting over (AC-3.9).
  const kept = await tx
    .selectFrom("google.spreadsheets")
    .select("id")
    .where("member_id", "=", member.id)
    .where("keep_up_to_date", "=", true)
    .executeTakeFirst();
  const keepUpToDate = kept !== undefined;
  const source = await readMoney(tx, current, { now: new Date(), language, keepUpToDate });
  return { ...source, language };
}

async function requireStillConnected(tx: Transaction, connectionId: string): Promise<void> {
  const { member } = await requireAdult(tx);
  const active = await activeConnection(tx, member.id);
  if (active?.id !== connectionId) throw new GoogleError("not_connected");
}

/**
 * Saves the new spreadsheet as the adult's latest and finishes the run
 * (AC-1.4, AC-1.6). Refused when meanwhile the adult left the house, the
 * account was disconnected, or the run was given up on.
 */
async function recordSpreadsheet(
  tx: Transaction,
  runId: string,
  made: ExportSource & { fileId: string },
): Promise<void> {
  const { member, house } = await requireAdult(tx);
  await lockSpreadsheets(tx, member.id);
  // Only the latest spreadsheet can be kept up to date, so "Keep it up to date"
  // moves over to the new one, as it stands now (AC-3.9).
  const kept = await tx
    .updateTable("google.spreadsheets")
    .set({ keep_up_to_date: false })
    .where("member_id", "=", member.id)
    .where("keep_up_to_date", "=", true)
    .returning("id")
    .execute();

  const connection = await tx
    .selectFrom("google.drive_connections")
    .select("id")
    .where("id", "=", made.connectionId)
    .where("member_id", "=", member.id)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    // Someone ending it now waits until this is saved, and then ends it.
    .forUpdate()
    .executeTakeFirst();
  if (!connection) throw new GoogleError("not_connected");

  const spreadsheet = await tx
    .insertInto("google.spreadsheets")
    .values({
      house_id: house.id,
      member_id: member.id,
      connection_id: made.connectionId,
      google_file_id: made.fileId,
      language: made.language,
      keep_up_to_date: kept.length > 0,
      last_refreshed_at: made.updatedAt,
      last_result: "ok",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const finished = await tx
    .updateTable("google.export_runs")
    .set({
      result: "ok",
      spreadsheet_id: spreadsheet.id,
      months: made.months,
      finished_at: sql<Date>`now()`,
    })
    .where("id", "=", runId)
    .where("result", "=", "running")
    .returning("id")
    .executeTakeFirst();
  if (!finished) throw new GoogleError("not_allowed");

  // A new spreadsheet answers "couldn't be updated" about the earlier ones.
  const failed = await tx
    .selectFrom("google.spreadsheets")
    .select("id")
    .where("member_id", "=", member.id)
    .where("last_result", "!=", "ok")
    .execute();
  for (const { id } of failed) await withdrawCopyFailed(tx, id);
}

/** Waits before asking the database again, when it didn't answer. */
const DATABASE_WAITS_MS = [1_000, 5_000];

/**
 * Marks the run as failed, and ends the connection when Google no longer
 * lets Homi in. Says whether the export was in fact saved: when only the
 * database's answer to that got lost, the spreadsheet is good.
 */
async function recordFailure(
  db: Database,
  runId: string,
  user: SignedInUser,
  connectionId: string | undefined,
  error: unknown,
): Promise<"saved" | "not_saved" | "unknown"> {
  const accessLost = isAccessLost(error);
  const code = failureCode(error);
  if (code === "internal") log.error("An export to Google Sheets broke", { error });
  else log.warn("An export to Google Sheets failed", { code });

  const markFailed = async (tx: Transaction) => {
    const { member } = await requireAdult(tx);
    await tx
      .updateTable("google.export_runs")
      .set({
        result: accessLost ? "access_lost" : "failed",
        error_code: code,
        finished_at: sql<Date>`now()`,
      })
      .where("id", "=", runId)
      .where("result", "=", "running")
      .execute();
    if (accessLost && connectionId) {
      await loseAccess(tx, member.id, connectionId, new Date());
    }
    const run = await tx
      .selectFrom("google.export_runs")
      .select("result")
      .where("id", "=", runId)
      .executeTakeFirst();
    return run?.result === "ok" ? "saved" : "not_saved";
  };
  for (let attempt = 0; ; attempt++) {
    try {
      return await withUserTransaction(user, markFailed, db);
    } catch (second) {
      // An adult who left the house can't write to it: nothing was saved, and
      // the run counts as cut off in ten minutes.
      if (isGoogleError(second)) return "not_saved";
      const wait = DATABASE_WAITS_MS[attempt];
      if (wait === undefined) {
        log.error("An export's failure couldn't be saved", { error: second });
        return "unknown";
      }
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

async function trash(client: GoogleClient, accessToken: string, fileId: string): Promise<void> {
  try {
    await client.trash(accessToken, fileId);
  } catch (error) {
    log.warn("A half-made spreadsheet couldn't be moved to the trash", {
      code: failureCode(error),
    });
  }
}

async function requireExportable(tx: Transaction, timeZone: string): Promise<void> {
  const range = await moneyRange(tx, timeZone, new Date());
  if (range.kind === "nothing") throw new GoogleError("nothing_to_export");
  if (range.kind === "too_long") throw new GoogleError("too_many_months");
}

import { sql } from "kysely";

import type { Database } from "@/lib/db/client";
import {
  withUserSnapshot,
  withUserTransaction,
  type SignedInUser,
  type Transaction,
} from "@/lib/db/transaction";
import { log } from "@/lib/log";
import { monthOf, todayIn } from "@/lib/months";
import { getFirstMonth, getMonthsForExport } from "@/modules/finance";
import type { Language } from "@/modules/identity";

import { GoogleCallError, type GoogleClient } from "../client/google-client";
import { requireAdult } from "../current";
import { GoogleError, isGoogleError, refusalsAsGoogleErrors } from "../errors";
import { exportRange } from "../rules/export-range";
import { STALE_RUN } from "../rules/run";
import { open, TokenUnreadableError } from "../rules/token-crypto";
import { buildWorkbook, type Workbook } from "../rules/workbook";
import { sheetLabels } from "../sheet-labels";
import { endOwnConnection } from "./connect";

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

  return refusalsAsGoogleErrors(async () => {
    // One that was cut off can't block the button for good.
    await tx
      .updateTable("google.export_runs")
      .set({ result: "failed", error_code: "cut_off", finished_at: sql<Date>`now()` })
      .where("member_id", "=", member.id)
      .where("result", "=", "running")
      .where("started_at", "<=", sql<Date>`now() - ${STALE_RUN}::interval`)
      .execute();
    // The database lets one run per adult be going (`export_runs_one_running`).
    const run = await tx
      .insertInto("google.export_runs")
      .values({ house_id: house.id, member_id: member.id, kind: "export" })
      .returning("id")
      .executeTakeFirstOrThrow();
    return run.id;
  });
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
      open(source.secret, tokenKey, { connectionId, memberId: source.memberId }),
    );
    ({ fileId } = await client.createSpreadsheet(accessToken, source.workbook));
    const made = { ...source, fileId };
    await withUserTransaction(user, (tx) => recordSpreadsheet(tx, runId, made), db);
  } catch (error) {
    const outcome = await recordFailure(db, runId, user, connectionId, error);
    // "unknown" stays: the spreadsheet is complete, and may be the one on the screen.
    if (accessToken && fileId && outcome === "not_saved") await trash(client, accessToken, fileId);
  }
}

type ExportSource = {
  memberId: string;
  connectionId: string;
  secret: Buffer;
  language: Language;
  updatedAt: Date;
  workbook: Workbook;
  months: number;
};

/** Everything the export needs, all from the same moment. */
async function readForExport(tx: Transaction, runId: string): Promise<ExportSource> {
  const { member, house } = await requireAdult(tx);
  const run = await tx
    .selectFrom("google.export_runs")
    .select("id")
    .where("id", "=", runId)
    .where("member_id", "=", member.id)
    .where("result", "=", "running")
    .executeTakeFirst();
  if (!run) throw new GoogleError("not_allowed");
  const connection = await activeConnection(tx, member.id);
  // The caller's own token, through the one function that gives it.
  const { rows } = await sql<{ secret: Buffer | null }>`
    select google.my_drive_token() as secret`.execute(tx);
  const secret = rows[0]?.secret;
  if (!connection || !secret) throw new GoogleError("not_connected");

  await requireExportable(tx, house.timeZone);
  const updatedAt = new Date();
  const money = await getMonthsForExport(tx, { to: monthOf(todayIn(house.timeZone, updatedAt)) });
  const workbook = buildWorkbook(
    { house, madeBy: member.displayName, updatedAt, keepUpToDate: false, money },
    member.language,
    sheetLabels(member.language),
  );
  return {
    memberId: member.id,
    connectionId: connection.id,
    secret,
    language: member.language,
    updatedAt,
    workbook,
    months: money.months.length,
  };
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
  // Only the latest spreadsheet can be kept up to date. First, as
  // `google.release_member` does, so the two never wait for each other.
  await tx
    .updateTable("google.spreadsheets")
    .set({ keep_up_to_date: false })
    .where("member_id", "=", member.id)
    .where("keep_up_to_date", "=", true)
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
  // A token that can't be read any more is as good as none: only connecting again helps.
  const accessLost =
    (error instanceof GoogleCallError && error.kind === "access_lost") ||
    error instanceof TokenUnreadableError;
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
      await endOwnConnection(tx, member.id, "access_lost", connectionId);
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

/** A short code for the run: Google's own, ours, or "internal" for a fault. */
function failureCode(error: unknown): string {
  if (error instanceof GoogleCallError || isGoogleError(error)) return error.code;
  return error instanceof TokenUnreadableError ? "token_unreadable" : "internal";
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

function activeConnection(tx: Transaction, memberId: string) {
  return tx
    .selectFrom("google.drive_connections")
    .select("id")
    .where("member_id", "=", memberId)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
}

async function requireExportable(tx: Transaction, timeZone: string): Promise<void> {
  const range = exportRange(await getFirstMonth(tx), monthOf(todayIn(timeZone)));
  if (range.kind === "nothing") throw new GoogleError("nothing_to_export");
  if (range.kind === "too_long") throw new GoogleError("too_many_months");
}

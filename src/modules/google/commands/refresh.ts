import { sql } from "kysely";

import type { Database } from "@/lib/db/client";
import {
  withSystemTransaction,
  withUserSnapshot,
  withUserTransaction,
  type SignedInUser,
  type Transaction,
} from "@/lib/db/transaction";
import { log } from "@/lib/log";
import { listLoginsForJobs, type Language } from "@/modules/identity";

import { GoogleCallError, type GoogleClient } from "../client/google-client";
import { requireAdult } from "../current";
import { GoogleError, isGoogleError } from "../errors";
import { isDue } from "../rules/due";
import { afterFailure, type GoogleFailure } from "../rules/failure";
import { tellCopyFailed, withdrawCopyFailed } from "../notify";
import { open } from "../rules/token-crypto";
import { endOwnConnection } from "./connect";
import { moneyRange, readMoney, type MoneySource } from "./read-money";
import { failureCode, isAccessLost, lockSpreadsheets, startRun } from "./runs";

/**
 * The nightly refresh (spec 011, User Story 3; research R9). The job runs
 * every hour; each spreadsheet kept up to date is refreshed once a night,
 * from 03:00 on its house's clocks (AC-3.8).
 *
 * The service role only looks for what's due. Everything about one
 * spreadsheet, its house's money above all, is then read and saved as the
 * adult whose it is, under their own row-level security.
 */

/** How many one run of the job takes; the next hour takes the rest. */
export const REFRESH_LIMIT = 20;
/** No new refresh starts after this long, so the last one fits the job's 300 seconds. */
export const STOP_STARTING_MS = 200_000;

export type RefreshOptions = {
  client: GoogleClient;
  tokenKey: Buffer;
  /** Only passed by tests. */
  clock?: () => Date;
  /** Only passed by tests, which share a database: the houses to look at. */
  houses?: readonly string[];
};

type Due = { spreadsheetId: string; user: SignedInUser };

/** Refreshes what's due, one after the other. One that fails doesn't stop the others. */
export async function refreshDue(db: Database, options: RefreshOptions): Promise<void> {
  const clock = options.clock ?? (() => new Date());
  const began = clock().getTime();
  const due = await withSystemTransaction((tx) => findDue(tx, clock(), options.houses), db);
  for (const each of due) {
    if (clock().getTime() - began >= STOP_STARTING_MS) break;
    try {
      await refreshOne(db, each, clock(), options);
    } catch (error) {
      // An export of theirs is going, or they've just left: nothing to refresh now.
      if (!isGoogleError(error)) log.error("A nightly refresh couldn't be recorded", { error });
    }
  }
}

/** Kept spreadsheets whose refresh is due, the longest-waiting first. */
async function findDue(tx: Transaction, now: Date, houses?: readonly string[]): Promise<Due[]> {
  const kept = await tx
    .selectFrom("google.spreadsheets as s")
    .innerJoin("google.drive_connections as c", "c.id", "s.connection_id")
    .select(["s.id", "s.member_id", "s.last_refreshed_at", lastTriedAt.as("last_tried_at")])
    .where("s.keep_up_to_date", "=", true)
    .where("s.deleted_at", "is", null)
    .where("c.ended_at", "is", null)
    .where("c.deleted_at", "is", null)
    .$if(houses !== undefined, (query) => query.where("s.house_id", "in", houses!))
    .orderBy("s.last_refreshed_at")
    .execute();
  // Leaves out who left or was removed, and deleted houses (AC-5.2, AC-6.3).
  const logins = new Map(
    (
      await listLoginsForJobs(
        tx,
        kept.map((row) => row.member_id),
      )
    ).map((login) => [login.memberId, login]),
  );
  return kept
    .flatMap((row) => {
      const login = logins.get(row.member_id);
      const times = { lastRefreshedAt: row.last_refreshed_at, lastTriedAt: row.last_tried_at };
      return login && isDue(times, now, login.timeZone)
        ? [{ spreadsheetId: row.id, user: { id: login.userId } }]
        : [];
    })
    .slice(0, REFRESH_LIMIT);
}

/** When a spreadsheet's last refresh was tried, whatever came of it. */
const lastTriedAt = sql<Date | null>`(
  select max(r.started_at) from google.export_runs r
  where r.spreadsheet_id = s.id and r.kind = 'refresh')`;

/** "Keep it up to date" went off, or the account was disconnected, during the refresh. */
class StoppedError extends Error {}

async function refreshOne(
  db: Database,
  { spreadsheetId, user }: Due,
  now: Date,
  { client, tokenKey }: RefreshOptions,
): Promise<void> {
  const as = <T>(step: (tx: Transaction) => Promise<T>) => withUserTransaction(user, step, db);
  const runId = await as((tx) => startRefresh(tx, spreadsheetId, now));
  if (runId === null) return;
  try {
    const source = await withUserSnapshot(user, (tx) => readForRefresh(tx, spreadsheetId, now), db);
    const { connectionId, memberId, fileId } = source;
    const accessToken = await client.accessToken(
      open(source.secret, tokenKey, { connectionId, memberId }),
    );
    // Google still lets a file in the trash be written, so this asks first (AC-4.1).
    const state = await client.fileState(accessToken, fileId);
    if (state !== "present") {
      throw new GoogleCallError("gone", state === "trashed" ? "trashed" : "not_found");
    }
    await client.replaceHomiTabs(accessToken, fileId, source.workbook, async () => {
      // Google may have taken a while. What was stopped meanwhile isn't written.
      if (!(await as((tx) => keptSpreadsheet(tx, spreadsheetId)))) throw new StoppedError();
    });
    await as((tx) => recordRefresh(tx, runId, spreadsheetId, source));
  } catch (error) {
    await as((tx) => recordFailure(tx, runId, spreadsheetId, error, now));
  }
}

/** Saves the run as going, or answers null when it's no longer due or kept. */
async function startRefresh(
  tx: Transaction,
  spreadsheetId: string,
  now: Date,
): Promise<string | null> {
  const { member, house } = await requireAdult(tx);
  const kept = await keptSpreadsheet(tx, spreadsheetId);
  if (!kept) return null;
  // Asked again here: another run of the job may have just done it.
  const times = { lastRefreshedAt: kept.last_refreshed_at, lastTriedAt: kept.last_tried_at };
  if (!isDue(times, now, house.timeZone)) return null;
  const unfinished = await tx
    .selectFrom("google.export_runs")
    .select("id")
    .where("spreadsheet_id", "=", spreadsheetId)
    .where("kind", "=", "refresh")
    .where("result", "=", "running")
    .executeTakeFirst();
  const runId = await startRun(tx, {
    memberId: member.id,
    houseId: house.id,
    kind: "refresh",
    spreadsheetId,
    startedAt: now,
  });
  // An earlier night's refresh was cut off, so it couldn't say so itself. It
  // counts now: a copy that never gets there doesn't fail silently (SC-004).
  if (unfinished) await countFailure(tx, spreadsheetId, "temporary", now);
  return runId;
}

/** The caller's own spreadsheet, while it's kept up to date in a connected account. */
async function keptSpreadsheet(tx: Transaction, spreadsheetId: string) {
  const { member } = await requireAdult(tx);
  return tx
    .selectFrom("google.spreadsheets as s")
    .innerJoin("google.drive_connections as c", "c.id", "s.connection_id")
    .select([
      "s.google_file_id",
      "s.language",
      "s.last_refreshed_at",
      lastTriedAt.as("last_tried_at"),
    ])
    .where("s.id", "=", spreadsheetId)
    .where("s.member_id", "=", member.id)
    .where("s.keep_up_to_date", "=", true)
    .where("s.deleted_at", "is", null)
    .where("c.ended_at", "is", null)
    .where("c.deleted_at", "is", null)
    .executeTakeFirst();
}

async function readForRefresh(
  tx: Transaction,
  spreadsheetId: string,
  now: Date,
): Promise<MoneySource & { fileId: string }> {
  const current = await requireAdult(tx);
  const kept = await keptSpreadsheet(tx, spreadsheetId);
  if (!kept) throw new StoppedError();
  // A house whose money was all deleted has no months left: the spreadsheet
  // then says so too. Over ten years of it is usually a mistyped year, so the
  // spreadsheet stays as it was (product owner, 2026-12-25).
  if ((await moneyRange(tx, current.house.timeZone, now)).kind === "too_long") {
    throw new GoogleError("too_many_months");
  }
  const source = await readMoney(tx, current, {
    now,
    // The language it was made in, whatever the adult uses today.
    language: kept.language as Language,
    keepUpToDate: true,
  });
  return { ...source, fileId: kept.google_file_id };
}

async function recordRefresh(
  tx: Transaction,
  runId: string,
  spreadsheetId: string,
  { memberId, months, updatedAt }: MoneySource,
): Promise<void> {
  await lockSpreadsheets(tx, memberId);
  await tx
    .updateTable("google.spreadsheets")
    .set({ last_refreshed_at: updatedAt, last_result: "ok", failed_nights: 0 })
    .where("id", "=", spreadsheetId)
    .execute();
  await withdrawCopyFailed(tx, spreadsheetId);
  await finishRun(tx, runId, { result: "ok", months });
}

/** Saves why it didn't work on the run, and does what research R9's table says. */
async function recordFailure(
  tx: Transaction,
  runId: string,
  spreadsheetId: string,
  error: unknown,
  now: Date,
): Promise<void> {
  const failure = failureOf(error);
  if (failure === "stopped") {
    return finishRun(tx, runId, { result: "failed", error_code: "stopped" });
  }
  const code = failureCode(error);
  if (code === "internal") log.error("A nightly refresh broke", { error });
  else log.warn("A nightly refresh failed", { code });

  await countFailure(tx, spreadsheetId, failure, now);
  await finishRun(tx, runId, { result: resultOf(failure), error_code: code });
}

/**
 * What a failed night does to the copy (AC-4.1–4.3): stop it, forget the
 * access, or count the night, and tell the adult when it's time. All in the
 * caller's transaction, so nobody is told of what wasn't saved. A copy that
 * was turned off meanwhile is left alone.
 */
async function countFailure(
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

const resultOf = (failure: GoogleFailure) =>
  failure === "temporary" ? "temporary_failure" : failure;

/**
 * What kind of failure it was (research R9's table). A fault of Homi's own,
 * and money from over ten years back, are temporary too: the next night may
 * work, and the third one tells the adult.
 */
function failureOf(error: unknown): GoogleFailure | "stopped" {
  if (isAccessLost(error)) return "access_lost";
  if (error instanceof GoogleCallError) return error.kind;
  if (error instanceof StoppedError) return "stopped";
  if (isGoogleError(error) && error.code !== "too_many_months") return "stopped";
  return "temporary";
}

async function finishRun(
  tx: Transaction,
  runId: string,
  outcome: { result: string; months?: number; error_code?: string },
): Promise<void> {
  await tx
    .updateTable("google.export_runs")
    .set({ ...outcome, finished_at: sql<Date>`now()` })
    .where("id", "=", runId)
    .where("result", "=", "running")
    .execute();
}

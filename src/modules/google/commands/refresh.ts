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
import type { GoogleFailure } from "../rules/failure";
import { withdrawCopyFailed } from "../notify";
import { STALE_RUN } from "../rules/run";
import { open } from "../rules/token-crypto";
import { closeCutOffRuns, countFailure } from "./failures";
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
/**
 * No new refresh starts after this long, so the last one normally fits the
 * job's 300 seconds. One that doesn't is cut off, and counts as a failed night
 * (`closeCutOffRuns`).
 */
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

/** Kept spreadsheets whose refresh is due, or was cut off: the longest-waiting first. */
async function findDue(tx: Transaction, now: Date, houses?: readonly string[]): Promise<Due[]> {
  const kept = await tx
    .selectFrom("google.spreadsheets as s")
    .innerJoin("google.drive_connections as c", "c.id", "s.connection_id")
    .select([
      "s.id",
      "s.member_id",
      "s.last_refreshed_at",
      lastTriedAt.as("last_tried_at"),
      cutOff.as("cut_off"),
    ])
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
      return login && (row.cut_off || isDue(times, now, login.timeZone))
        ? [{ spreadsheetId: row.id, user: { id: login.userId } }]
        : [];
    })
    .slice(0, REFRESH_LIMIT);
}

/** When a spreadsheet's last refresh was tried, whatever came of it. */
const lastTriedAt = sql<Date | null>`(
  select max(r.started_at) from google.export_runs r
  where r.spreadsheet_id = s.id and r.kind = 'refresh')`;

/** Its last refresh was cut off, and nobody has counted that yet. */
const cutOff = sql<boolean>`exists (
  select from google.export_runs r
  where r.spreadsheet_id = s.id and r.kind = 'refresh' and r.result = 'running'
    and r.started_at <= now() - ${STALE_RUN}::interval)`;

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
      open(source.secret, tokenKey, { purpose: "drive", connectionId, memberId }),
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

/**
 * Closes a refresh that was cut off, then saves the run as going, or answers
 * null when it's no longer due or kept.
 */
async function startRefresh(
  tx: Transaction,
  spreadsheetId: string,
  now: Date,
): Promise<string | null> {
  const { member, house } = await requireAdult(tx);
  await closeCutOffRuns(tx, member.id, now);
  const kept = await keptSpreadsheet(tx, spreadsheetId);
  if (!kept) return null;
  // Asked again here: another run of the job may have just done it.
  const times = { lastRefreshedAt: kept.last_refreshed_at, lastTriedAt: kept.last_tried_at };
  if (!isDue(times, now, house.timeZone)) return null;
  return startRun(tx, {
    memberId: member.id,
    houseId: house.id,
    kind: "refresh",
    spreadsheetId,
    startedAt: now,
  });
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

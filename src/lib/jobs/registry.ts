import "server-only";

import { sql } from "kysely";

import { getDb, type Database } from "@/lib/db/client";
import { withSystemTransaction } from "@/lib/db/transaction";
import { log } from "@/lib/log";

import { documentsRenewals } from "./documentsRenewals";
import { financeBillsWaiting } from "./financeBillsWaiting";
import { financeIncome } from "./financeIncome";
import { googleCalendarSync } from "./googleCalendarSync";
import { googleSheetsRefresh } from "./googleSheetsRefresh";
import { heartbeat } from "./heartbeat";
import { notificationsSend } from "./notificationsSend";
import { tasksOccurrences } from "./tasksOccurrences";
import { tasksReminders } from "./tasksReminders";
import { tasksUnassignedSoon } from "./tasksUnassignedSoon";
import type { Job } from "./types";

/**
 * Scheduled jobs (spec 001, T026; research R16; architecture.md "Scheduled
 * jobs").
 *
 * Most jobs are a function that does its work inside one transaction with
 * full access (`withSystemTransaction`), so a job that fails leaves no
 * half-done changes. A job that calls other services runs its own
 * transactions instead (spec 008, research R4): a transaction must not stay
 * open while it waits on the network. Later specs add their jobs here,
 * calling their module's index.ts.
 *
 * The timer calls three of them only when the database finds something for
 * them to do (migration 0049): whoever changes what such a job looks for
 * changes its question there too.
 */
export type { Job, OwnTransactionsJob, TransactionJob } from "./types";

/** Every job the endpoint can run, by the name in its address. */
export const JOBS: Readonly<Record<string, Job>> = {
  heartbeat,
  // Spec 003: recurring income, every hour at minute 5 (migration 0013).
  "finance-income": financeIncome,
  // Spec 007: repeating tasks' occurrences, every day at 02:15 UTC (migration 0019).
  "tasks-occurrences": tasksOccurrences,
  // Spec 008: sends due notifications, every minute (migration 0022). Its own transactions.
  "notifications-send": notificationsSend,
  // Spec 008: "bill waiting", every hour at minute 25 (migration 0024).
  "finance-bills-waiting": financeBillsWaiting,
  // Spec 008: "nobody has taken", every hour at minute 20 (migration 0025).
  "tasks-unassigned-soon": tasksUnassignedSoon,
  // Spec 008: due reminders, every 5 minutes (migration 0027).
  "tasks-reminders": tasksReminders,
  // Spec 010: renewal tasks and due snoozes, every hour at minute 35 (migration 0038).
  "documents-renewals": documentsRenewals,
  // Spec 011: Google spreadsheets kept up to date, every hour at minute 45 (migration 0042). Its own transactions.
  "google-sheets-refresh": googleSheetsRefresh,
  // Spec 013: connected Google calendars, every 5 minutes (migration 0046). Its own transactions.
  "google-calendar-sync": googleCalendarSync,
};

/** The job with this name, or undefined. Only the registry's own names count. */
export function findJob(
  name: string,
  registry: Readonly<Record<string, Job>> = JOBS,
): Job | undefined {
  return Object.hasOwn(registry, name) ? registry[name] : undefined;
}

export type JobStatus = "ok" | "error";

/**
 * Runs a job and records it in `platform.job_runs` (data-model.md): the start
 * time first, then the finish time and `ok` or `error`. The record is written
 * in its own transactions, so a failed run is still recorded even though the
 * job's own changes are undone. Errors are logged (redacted), never thrown.
 * `db` is only passed by tests.
 */
export async function runJob(name: string, job: Job, db: Database = getDb()): Promise<JobStatus> {
  await withSystemTransaction(async (tx) => {
    await tx
      .insertInto("platform.job_runs")
      .values({ job: name, last_started_at: sql`now()` })
      .onConflict((conflict) => conflict.column("job").doUpdateSet({ last_started_at: sql`now()` }))
      .execute();
  }, db);

  let status: JobStatus = "ok";
  try {
    if (typeof job === "function") await withSystemTransaction(job, db);
    else await job.ownTransactions(db);
  } catch (error) {
    status = "error";
    log.error("Scheduled job failed", { job: name, error });
  }

  await withSystemTransaction(async (tx) => {
    await tx
      .updateTable("platform.job_runs")
      .set({ last_finished_at: sql`now()`, last_status: status })
      .where("job", "=", name)
      .execute();
  }, db);
  return status;
}

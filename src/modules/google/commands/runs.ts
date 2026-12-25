import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { GoogleCallError } from "../client/google-client";
import { isGoogleError, refusalsAsGoogleErrors } from "../errors";
import { STALE_RUN } from "../rules/run";
import { TokenUnreadableError } from "../rules/token-crypto";

/** What "Export now" and the nightly refresh share: their runs, and why one failed. */

type NewRun = {
  memberId: string;
  houseId: string;
} & ({ kind: "export" } | { kind: "refresh"; spreadsheetId: string; startedAt: Date });

/**
 * Saves a run as going, and returns its id. The database lets one run per
 * adult be going (`export_runs_one_running`), so an export and a refresh of
 * the same adult never overlap: `already_running`.
 */
export async function startRun(tx: Transaction, run: NewRun): Promise<string> {
  return refusalsAsGoogleErrors(async () => {
    // One that was cut off can't block the next for good.
    await tx
      .updateTable("google.export_runs")
      .set({ result: "failed", error_code: "cut_off", finished_at: sql<Date>`now()` })
      .where("member_id", "=", run.memberId)
      .where("result", "=", "running")
      .where("started_at", "<=", sql<Date>`now() - ${STALE_RUN}::interval`)
      .execute();
    const { id } = await tx
      .insertInto("google.export_runs")
      .values({
        house_id: run.houseId,
        member_id: run.memberId,
        kind: run.kind,
        ...(run.kind === "refresh"
          ? { spreadsheet_id: run.spreadsheetId, started_at: run.startedAt }
          : {}),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return id;
  });
}

/** A short code for the run: Google's own, ours, or "internal" for a fault. */
export function failureCode(error: unknown): string {
  if (error instanceof GoogleCallError || isGoogleError(error)) return error.code;
  return error instanceof TokenUnreadableError ? "token_unreadable" : "internal";
}

/** A token that can't be read any more is as good as none: only connecting again helps. */
export function isAccessLost(error: unknown): boolean {
  return (
    (error instanceof GoogleCallError && error.kind === "access_lost") ||
    error instanceof TokenUnreadableError
  );
}

/**
 * Locks the adult's spreadsheets, before anything that changes which one is
 * kept up to date. Everything that does starts here, and takes the token and
 * the connection after it: two at the same moment wait for each other
 * instead of blocking one another, and only the latest is ever kept.
 */
export async function lockSpreadsheets(tx: Transaction, memberId: string): Promise<void> {
  await tx
    .selectFrom("google.spreadsheets")
    .select("id")
    .where("member_id", "=", memberId)
    .orderBy("id")
    .forUpdate()
    .execute();
}

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { monthOf, todayIn } from "@/lib/months";
import { getFirstMonth } from "@/modules/finance";

import type { GoogleSettings } from "../client/settings";
import { requireAdult } from "../current";
import { exportRange, type ExportRange } from "../rules/export-range";
import { STALE_RUN } from "../rules/run";

export type ExportScreen = {
  /** The caller's own Google account, or null when none is connected. */
  connected: { email: string } | null;
  /** The last connection ended because Google no longer lets Homi in. */
  accessLost: boolean;
  /** The caller's newest spreadsheet in the connected account. */
  latest: {
    url: string;
    keepUpToDate: boolean;
    lastRefreshedAt: Date | null;
    lastResult: string;
    stoppedAt: Date | null;
  } | null;
  /** Homi is writing to Google for the caller right now. */
  running: boolean;
  /** What's running is the nightly refresh, not an export. */
  updating: boolean;
  /** How the last export since connecting ended; null while one is going. */
  lastExport: "ok" | "failed" | null;
  /** Whether there's money to export. */
  money: ExportRange;
};

/**
 * Everything the export screen shows (spec 011, contracts/google-module.md),
 * for the signed-in adult and about them alone: another adult's account is
 * never here, and neither is a token.
 */
export async function getExportScreen(
  tx: Transaction,
  settings: Pick<GoogleSettings, "documentsUrl">,
): Promise<ExportScreen> {
  const { member, house } = await requireAdult(tx);

  // Read first: an export that finishes while this is being read is then
  // either still going here, and the screen looks again, or its spreadsheet is
  // found below. The other way round, both could be missed.
  const running = await tx
    .selectFrom("google.export_runs")
    .select("kind")
    .where("member_id", "=", member.id)
    .where("result", "=", "running")
    .where("started_at", ">", sql<Date>`now() - ${STALE_RUN}::interval`)
    .where("deleted_at", "is", null)
    .executeTakeFirst();

  const connection = await tx
    .selectFrom("google.drive_connections")
    .select(["id", "google_email", "created_at", "ended_at", "ended_reason"])
    .where("member_id", "=", member.id)
    .where("deleted_at", "is", null)
    // The active one first, then the one that ended last.
    .orderBy("ended_at", (order) => order.desc().nullsFirst())
    .limit(1)
    .executeTakeFirst();
  const active = connection && connection.ended_at === null ? connection : null;

  const latest = active
    ? await tx
        .selectFrom("google.spreadsheets")
        .select([
          "google_file_id",
          "keep_up_to_date",
          "last_refreshed_at",
          "last_result",
          "stopped_at",
        ])
        .where("connection_id", "=", active.id)
        .where("deleted_at", "is", null)
        .orderBy("created_at", "desc")
        .limit(1)
        .executeTakeFirst()
    : undefined;

  const lastExport =
    active && !running
      ? await tx
          .selectFrom("google.export_runs")
          .select("result")
          .where("member_id", "=", member.id)
          .where("kind", "=", "export")
          .where("started_at", ">=", active.created_at)
          .where("deleted_at", "is", null)
          .orderBy("started_at", "desc")
          .limit(1)
          .executeTakeFirst()
      : undefined;

  return {
    connected: active ? { email: active.google_email } : null,
    accessLost: connection?.ended_reason === "access_lost",
    latest: latest
      ? {
          url: `${settings.documentsUrl}/${encodeURIComponent(latest.google_file_id)}`,
          keepUpToDate: latest.keep_up_to_date,
          lastRefreshedAt: latest.last_refreshed_at,
          lastResult: latest.last_result,
          stoppedAt: latest.stopped_at,
        }
      : null,
    running: running !== undefined,
    updating: running?.kind === "refresh",
    // A run still marked "running" here is too old to be going.
    lastExport: lastExport ? (lastExport.result === "ok" ? "ok" : "failed") : null,
    money: exportRange(await getFirstMonth(tx), monthOf(todayIn(house.timeZone))),
  };
}

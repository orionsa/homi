import "server-only";

import type { Database } from "@/lib/db/client";
import { withSystemTransaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { log } from "@/lib/log";
import { readReleaseSwitch } from "@/lib/release";
import { googleSettings, httpGoogleClient, refreshDue } from "@/modules/google";

import type { OwnTransactionsJob } from "./types";

/**
 * The `google-sheets-refresh` job (spec 011, research R9; AC-3.8): every
 * hour at minute 45 it refreshes the spreadsheets kept up to date that are
 * due, from 03:00 in each house's time zone, each once a night. It runs its
 * own transactions, because it waits on Google.
 *
 * In production it does nothing while `export` or `finance` is off (AC-6.7).
 * Without the Google settings it does nothing either.
 */
export function googleSheetsRefreshJob(
  env: () => Env = () => parseEnv(process.env),
  refresh: typeof refreshDue = refreshDue,
): OwnTransactionsJob {
  return {
    ownTransactions: async (db: Database) => {
      const now = env();
      if (now.HOMI_ENV === "production") {
        const on = await withSystemTransaction(
          async (tx) =>
            (await readReleaseSwitch(tx, "finance")) && (await readReleaseSwitch(tx, "export")),
          db,
        );
        if (!on) return;
      }
      const settings = googleSettings(now);
      if (!settings) {
        log.warn("The Google settings aren't set: no spreadsheet was refreshed");
        return;
      }
      await refresh(db, { client: httpGoogleClient(settings), tokenKey: settings.tokenKey });
    },
  };
}

export const googleSheetsRefresh = googleSheetsRefreshJob();

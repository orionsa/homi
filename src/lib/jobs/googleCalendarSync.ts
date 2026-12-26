import "server-only";

import { isCalendarReleased } from "@/lib/calendar/released";
import type { Database } from "@/lib/db/client";
import { parseEnv, type Env } from "@/lib/env";
import { log } from "@/lib/log";
import { googleSettings, httpGoogleClient, removeCalendars, syncCalendars } from "@/modules/google";

import type { OwnTransactionsJob } from "./types";

const STOP_STARTING_MS = 200_000;

/**
 * The `google-calendar-sync` job (spec 013, research R4): every 5 minutes it
 * brings the connected calendars that differ from Homi up to date. Most were
 * already, right after each change; this finishes what was cut off or failed,
 * and sends the occurrences the daily job made. It runs its own transactions,
 * because it waits on Google.
 *
 * In production it syncs nothing while `calendar` or `tasks` is off (AC-6.8).
 * What must not wait for a switch, it does first (research R9): removing the
 * calendars of people who stopped or left, and forgetting their access after
 * 24 hours, which needs no Google settings either.
 */
export function googleCalendarSyncJob(
  env: () => Env = () => parseEnv(process.env),
  sync: typeof syncCalendars = syncCalendars,
  remove: typeof removeCalendars = removeCalendars,
): OwnTransactionsJob {
  return {
    ownTransactions: async (db: Database) => {
      const now = env();
      const settings = googleSettings(now);
      const google = settings && {
        client: httpGoogleClient(settings),
        tokenKey: settings.tokenKey,
      };
      // One limit for all of it: the job's address may run for 300 seconds.
      const deadline = new Date(Date.now() + STOP_STARTING_MS);
      let failed: unknown;
      try {
        await remove(db, { google, deadline });
      } catch (error) {
        // The syncs still run; the job then fails, so its record shows it.
        failed = error;
      }
      if (!google) {
        log.warn("The Google settings aren't set: no calendar was synced");
      } else if (await isCalendarReleased(db, now)) {
        await sync(db, { ...google, appUrl: now.appUrl, deadline });
      }
      if (failed) throw failed;
    },
  };
}

export const googleCalendarSync = googleCalendarSyncJob();

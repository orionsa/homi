import "server-only";

import { isCalendarReleased } from "@/lib/calendar/released";
import type { Database } from "@/lib/db/client";
import { parseEnv, type Env } from "@/lib/env";
import { log } from "@/lib/log";
import { googleSettings, httpGoogleClient, syncCalendars } from "@/modules/google";

import type { OwnTransactionsJob } from "./types";

/**
 * The `google-calendar-sync` job (spec 013, research R4): every 5 minutes it
 * brings the connected calendars that differ from Homi up to date. Most were
 * already, right after each change; this finishes what was cut off or failed,
 * and sends the occurrences the daily job made. It runs its own transactions,
 * because it waits on Google.
 *
 * In production it syncs nothing while `calendar` or `tasks` is off (AC-6.8).
 */
export function googleCalendarSyncJob(
  env: () => Env = () => parseEnv(process.env),
  sync: typeof syncCalendars = syncCalendars,
): OwnTransactionsJob {
  return {
    ownTransactions: async (db: Database) => {
      const now = env();
      const settings = googleSettings(now);
      if (!settings) {
        log.warn("The Google settings aren't set: no calendar was synced");
        return;
      }
      if (!(await isCalendarReleased(db, now))) return;
      await sync(db, {
        client: httpGoogleClient(settings),
        tokenKey: settings.tokenKey,
        appUrl: now.appUrl,
      });
    },
  };
}

export const googleCalendarSync = googleCalendarSyncJob();

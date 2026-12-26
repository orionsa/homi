import "server-only";

import { after } from "next/server";

import { getDb, type Database } from "@/lib/db/client";
import { withSystemTransaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { log } from "@/lib/log";
import { readReleaseSwitch } from "@/lib/release";
import { googleSettings, httpGoogleClient, syncCalendars } from "@/modules/google";

/**
 * Whether anything may be synced: always locally and on previews, and in
 * production only while both `calendar` and `tasks` are on (spec 013, AC-6.8).
 */
export async function isCalendarReleased(db: Database, env: Env): Promise<boolean> {
  if (env.HOMI_ENV !== "production") return true;
  return withSystemTransaction(
    async (tx) =>
      (await readReleaseSwitch(tx, "tasks")) && (await readReleaseSwitch(tx, "calendar")),
    db,
  );
}

/**
 * Brings the house's connected calendars up to date right after the response
 * (spec 013, research R4), so most changes arrive within seconds and nobody
 * waits for Google (AC-5.3). The whole house, since one change can touch two
 * adults' calendars. Call it once the change has committed. Without the Google
 * settings it does nothing. Nothing is lost if it fails: the
 * `google-calendar-sync` job goes over every calendar.
 */
export function syncHouseCalendarsAfterResponse(houseId: string): void {
  const env = parseEnv(process.env);
  const settings = googleSettings(env);
  if (!settings) return;
  after(async () => {
    try {
      const db = getDb();
      if (!(await isCalendarReleased(db, env))) return;
      await syncCalendars(db, {
        client: httpGoogleClient(settings),
        tokenKey: settings.tokenKey,
        appUrl: env.appUrl,
        houseId,
      });
    } catch (error) {
      log.error("Syncing calendars after a change failed", { error });
    }
  });
}

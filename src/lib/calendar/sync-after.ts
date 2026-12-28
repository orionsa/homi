import "server-only";

import { after } from "next/server";

import { getDb } from "@/lib/db/client";
import { parseEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { googleSettings, httpGoogleClient, syncCalendars } from "@/modules/google";

import { isCalendarReleased } from "./released";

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

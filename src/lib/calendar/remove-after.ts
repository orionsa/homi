import "server-only";

import { after } from "next/server";

import { getDb } from "@/lib/db/client";
import { parseEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { googleSettings, httpGoogleClient, removeCalendars } from "@/modules/google";

/**
 * Takes the "Homi" calendar out of Google right after the response (spec 013,
 * AC-6.1–6.3; research R9): call it once disconnecting, connecting another
 * account, leaving, removing a member or deleting the house has committed, so
 * none of them waits for Google. It works whether or not `calendar` is on, so
 * nothing is left behind. What doesn't work now, the `google-calendar-sync`
 * job tries again.
 */
export function removeCalendarsAfterResponse(): void {
  const settings = googleSettings(parseEnv(process.env));
  if (!settings) return;
  after(async () => {
    try {
      const google = { client: httpGoogleClient(settings), tokenKey: settings.tokenKey };
      await removeCalendars(getDb(), { google });
    } catch (error) {
      log.error("Removing calendars after a change failed", { error });
    }
  });
}

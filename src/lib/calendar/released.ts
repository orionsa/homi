import "server-only";

import type { Database } from "@/lib/db/client";
import { withSystemTransaction } from "@/lib/db/transaction";
import type { Env } from "@/lib/env";
import { readReleaseSwitch } from "@/lib/release";

/**
 * Whether anything may be synced: always locally and on previews, and in
 * production only while both `calendar` and `tasks` are on (spec 013, AC-6.8).
 */
export async function isCalendarReleased(
  db: Database,
  { HOMI_ENV }: Pick<Env, "HOMI_ENV">,
): Promise<boolean> {
  if (HOMI_ENV !== "production") return true;
  return withSystemTransaction(
    async (tx) =>
      (await readReleaseSwitch(tx, "tasks")) && (await readReleaseSwitch(tx, "calendar")),
    db,
  );
}

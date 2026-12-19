import "server-only";

import type { Transaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { readReleaseSwitch } from "@/lib/release";
import { createDueRenewals, sendDueSnoozes } from "@/modules/documents";

/**
 * The `documents-renewals` job (spec 010, research R4; AC-4.1, AC-4.3):
 * every hour at minute 35, in each house from 09:00 house time, every
 * document whose renewal window has started gets its renewal task, and every
 * adult gets "Renewal coming up"; then each snooze whose time has come brings
 * it back to the one who snoozed (research R6). It catches up after missed
 * runs; running it again creates and sends nothing.
 *
 * In production it does nothing while `documents`, `tasks` or
 * `notifications` is off (AC-8.6): the tasks need `tasks`, the notification
 * needs `notifications`.
 */
export function documentsRenewalsJob(
  homiEnv: () => Env["HOMI_ENV"] = () => parseEnv(process.env).HOMI_ENV,
  clock: () => Date = () => new Date(),
) {
  return async (tx: Transaction): Promise<void> => {
    if (homiEnv() === "production") {
      for (const feature of ["documents", "tasks", "notifications"] as const) {
        if (!(await readReleaseSwitch(tx, feature))) return;
      }
    }
    const now = clock();
    await createDueRenewals(tx, now);
    await sendDueSnoozes(tx, now);
  };
}

export const documentsRenewals = documentsRenewalsJob();

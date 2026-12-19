import "server-only";

import type { Transaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { readReleaseSwitch } from "@/lib/release";
import { createDueRenewals } from "@/modules/documents";

/**
 * The `documents-renewals` job (spec 010, research R4; AC-4.1, AC-4.3):
 * every hour at minute 35, in each house from 09:00 house time, every
 * document whose renewal window has started gets its renewal task, and every
 * adult gets "Renewal coming up". It catches up after missed runs; running
 * it again creates nothing.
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
    await createDueRenewals(tx, clock());
  };
}

export const documentsRenewals = documentsRenewalsJob();

import "server-only";

import type { Transaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { readReleaseSwitch } from "@/lib/release";
import { createUpcomingOccurrences } from "@/modules/tasks";

/**
 * The `tasks-occurrences` job (spec 007, AC-9.2; research R5): every day at
 * 02:15 UTC it makes each repeating task's occurrences that have come within
 * 60 days. Running it again adds nothing; missed days catch up.
 *
 * In production it does nothing while the `tasks` switch is off.
 */
export function tasksOccurrencesJob(
  homiEnv: () => Env["HOMI_ENV"] = () => parseEnv(process.env).HOMI_ENV,
) {
  return async (tx: Transaction): Promise<void> => {
    if (homiEnv() === "production" && !(await readReleaseSwitch(tx, "tasks"))) return;
    await createUpcomingOccurrences(tx);
  };
}

export const tasksOccurrences = tasksOccurrencesJob();

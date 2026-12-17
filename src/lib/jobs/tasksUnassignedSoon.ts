import "server-only";

import type { Transaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { readReleaseSwitch } from "@/lib/release";
import { alertUnassignedSoon } from "@/modules/tasks";

/**
 * The `tasks-unassigned-soon` job (spec 008, AC-3.3; research R9): every
 * hour at minute 20, every adult hears of Open tasks due within 2 days,
 * once per task, with "I'll take it". Running it again adds nothing.
 *
 * In production it does nothing while `tasks` or `notifications` is off.
 */
export function tasksUnassignedSoonJob(
  homiEnv: () => Env["HOMI_ENV"] = () => parseEnv(process.env).HOMI_ENV,
  clock: () => Date = () => new Date(),
) {
  return async (tx: Transaction): Promise<void> => {
    if (homiEnv() === "production") {
      if (!(await readReleaseSwitch(tx, "tasks"))) return;
      if (!(await readReleaseSwitch(tx, "notifications"))) return;
    }
    await alertUnassignedSoon(tx, clock());
  };
}

export const tasksUnassignedSoon = tasksUnassignedSoonJob();

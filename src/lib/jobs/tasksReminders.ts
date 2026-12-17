import "server-only";

import type { Transaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { readReleaseSwitch } from "@/lib/release";
import { sendDueReminders } from "@/modules/tasks";

/**
 * The `tasks-reminders` job (spec 008, AC-4.2, AC-4.3, AC-4.6, AC-4.7;
 * research R9): every 5 minutes, the reminders whose time has come go to a
 * task's assignee or an event's adult participants, once per time. Running
 * it again adds nothing.
 *
 * In production it does nothing while `tasks` or `notifications` is off.
 */
export function tasksRemindersJob(
  homiEnv: () => Env["HOMI_ENV"] = () => parseEnv(process.env).HOMI_ENV,
  clock: () => Date = () => new Date(),
) {
  return async (tx: Transaction): Promise<void> => {
    if (homiEnv() === "production") {
      if (!(await readReleaseSwitch(tx, "tasks"))) return;
      if (!(await readReleaseSwitch(tx, "notifications"))) return;
    }
    await sendDueReminders(tx, clock());
  };
}

export const tasksReminders = tasksRemindersJob();

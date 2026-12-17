import "server-only";

import type { Database } from "@/lib/db/client";
import { withSystemTransaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { log } from "@/lib/log";
import type { Push } from "@/lib/push/outcome";
import { webPush } from "@/lib/push/send";
import { readReleaseSwitch } from "@/lib/release";
import { sendDue } from "@/modules/notifications";

import type { OwnTransactionsJob } from "./types";

/**
 * The `notifications-send` job (spec 008, research R4): every minute it
 * sends every due phone notification. It's the safety net: most go out
 * right after the action that made them (src/lib/notifications/send-after.ts).
 * It runs its own transactions, because it waits on the push services.
 *
 * In production it does nothing while the `notifications` switch is off.
 * Without push keys (allowed locally only) it sends nothing.
 */
export function notificationsSendJob(
  homiEnv: () => Env["HOMI_ENV"] = () => parseEnv(process.env).HOMI_ENV,
  push: () => Push | null = () => webPush(process.env),
): OwnTransactionsJob {
  return {
    ownTransactions: async (db: Database) => {
      if (homiEnv() === "production") {
        const on = await withSystemTransaction((tx) => readReleaseSwitch(tx, "notifications"), db);
        if (!on) return;
      }
      const sender = push();
      if (!sender) {
        log.warn("Push keys aren't set: no phone notifications were sent");
        return;
      }
      // One run takes up to 100 rows; keep going while there's more, up to 10 rounds.
      for (let round = 0; round < 10; round++) {
        const { claimed } = await sendDue(db, { push: sender });
        if (claimed === 0) break;
      }
    },
  };
}

export const notificationsSend = notificationsSendJob();

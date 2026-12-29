import "server-only";

import type { Database } from "@/lib/db/client";
import { withSystemTransaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { log } from "@/lib/log";
import type { Push } from "@/lib/push/outcome";
import { webPush } from "@/lib/push/send";
import { readReleaseSwitch } from "@/lib/release";
import { CLAIM_LIMIT, sendDue } from "@/modules/notifications";

import type { OwnTransactionsJob } from "./types";

/**
 * The `notifications-send` job (spec 008, research R4): sends every due
 * phone notification. The timer looks every minute, and calls it only when one
 * is due (migration 0049). It's the safety net: most go out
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
      // One round takes up to 100 rows. Another round only while a full one
      // still pushed something, up to 3: the next minute's run does the rest.
      for (let round = 0; round < 3; round++) {
        const { claimed, attempted } = await sendDue(db, { push: sender });
        if (claimed < CLAIM_LIMIT || attempted === 0) break;
      }
    },
  };
}

export const notificationsSend = notificationsSendJob();

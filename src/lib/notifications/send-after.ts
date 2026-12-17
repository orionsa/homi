import "server-only";

import { after } from "next/server";

import { getDb } from "@/lib/db/client";
import { log } from "@/lib/log";
import { webPush } from "@/lib/push/send";
import { sendDue } from "@/modules/notifications";

/**
 * Sends these people's due notifications right after the response (spec
 * 008, research R4; SC-001), so most arrive within seconds instead of at
 * the next minute's job. Call it from a server action after the change that
 * enqueued them has committed. Nothing is lost if it fails: the
 * `notifications-send` job sends them within a minute.
 */
export function sendAfterResponse(memberIds: readonly string[]): void {
  const push = webPush(process.env);
  if (!push || memberIds.length === 0) return;
  after(async () => {
    for (const memberId of new Set(memberIds)) {
      try {
        await sendDue(getDb(), { memberId, push });
      } catch (error) {
        log.error("Sending right after an action failed", { error });
      }
    }
  });
}

import type { Database } from "@/lib/db/client";
import { withSystemTransaction, type Transaction } from "@/lib/db/transaction";
import { log } from "@/lib/log";

import type { GoogleClient } from "../../client/google-client";
import { open } from "../../rules/token-crypto";
import { failureCode, isAccessLost } from "../runs";
import {
  claimRemoval,
  findRemovals,
  finishRemoval,
  recordRemovalFailed,
  type PendingRemoval,
} from "./store";

/**
 * Taking the "Homi" calendar out of someone's Google account once their
 * connection ended (spec 013, AC-6.1–6.3; research R9): right after the
 * answer, and again by the job until it works, for 24 hours. Then Homi forgets
 * the access either way.
 *
 * All of it as the system role: someone who left can't read their old row. It
 * uses only the connection's own access and calendar. No transaction is open
 * while Google answers.
 */

/** No removal starts after this long; the next run takes the rest. */
const STOP_REMOVING_MS = 60_000;

export type RemoveOptions = {
  /** Null without the Google settings: then only what's over 24 hours old is given up. */
  google: { client: GoogleClient; tokenKey: Buffer } | null;
  /** Only these connections. Every one that's waiting when left out. */
  connections?: readonly string[];
  /** No removal starts after this, when it's sooner than the usual minute. */
  deadline?: Date;
  /** Only passed by tests. */
  clock?: () => Date;
  /** Only passed by tests, which share a database: the houses to look at. */
  houses?: readonly string[];
};

export async function removeCalendars(
  db: Database,
  { google, connections, deadline, houses, clock = () => new Date() }: RemoveOptions,
): Promise<void> {
  const stopAt = Math.min(clock().getTime() + STOP_REMOVING_MS, deadline?.getTime() ?? Infinity);
  const system = <T>(step: (tx: Transaction) => Promise<T>) => withSystemTransaction(step, db);
  const removals = await system((tx) => findRemovals(tx, { connections, houses }));

  // First, and without Google: no access is kept longer than 24 hours.
  const waiting: PendingRemoval[] = [];
  for (const removal of removals) {
    if (removal.until > clock()) {
      waiting.push(removal);
      continue;
    }
    try {
      await system((tx) => finishRemoval(tx, removal.id, "gave_up"));
      log.warn("A calendar couldn't be removed in 24 hours: its access was forgotten");
    } catch (error) {
      // One that can't be recorded doesn't stop the others.
      log.error("Giving up a calendar's removal couldn't be recorded", { error });
    }
  }
  if (!google) return;

  for (const removal of waiting) {
    if (clock().getTime() >= stopAt) break;
    try {
      await removeOne(system, google, removal);
    } catch (error) {
      log.error("A calendar's removal couldn't be recorded", { error });
    }
  }
}

async function removeOne(
  system: <T>(step: (tx: Transaction) => Promise<T>) => Promise<T>,
  { client, tokenKey }: { client: GoogleClient; tokenKey: Buffer },
  { id, memberId }: PendingRemoval,
): Promise<void> {
  // A sync that's still finishing has it: that one removes the calendar itself.
  const claim = await system((tx) => claimRemoval(tx, id));
  if (!claim) return;
  try {
    // Without an id no calendar was made after all.
    if (claim.calendarId) {
      const binding = { purpose: "calendar", connectionId: id, memberId } as const;
      const access = await client.accessToken(open(claim.secret, tokenKey, binding));
      // Already gone counts as removed.
      await client.deleteCalendar(access, claim.calendarId);
    }
    await system((tx) => finishRemoval(tx, id, "done"));
  } catch (error) {
    const code = failureCode(error);
    if (code === "internal") log.error("Removing a calendar broke", { error });
    else log.warn("A calendar couldn't be removed", { code });
    // Without access, trying again can't help.
    if (isAccessLost(error)) await system((tx) => finishRemoval(tx, id, "gave_up"));
    else await system((tx) => recordRemovalFailed(tx, id, code));
  }
}

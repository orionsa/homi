import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../current";
import { CALENDAR_UNSURE } from "../rules/calendar-failure";

/** How keeping the calendar up to date is going (contracts/routes.md, the screen's states). */
export type CalendarProgress =
  /** The first sync is going, or about to (AC-1.5). */
  | { state: "first" }
  /** The last one worked (AC-1.6). */
  | { state: "worked"; at: Date }
  /** Google can't be reached; Homi keeps trying (AC-5.3). `workedAt` is null before the first. */
  | { state: "failing"; since: Date; workedAt: Date | null };

export type CalendarScreen = {
  /** The caller's own Google account, or null when none is connected. */
  connected: { email: string; progress: CalendarProgress } | null;
  /** Why it stopped by itself, until they connect again (AC-5.1, AC-5.2). */
  stopped: "calendar_gone" | "access_lost" | null;
  /**
   * After disconnecting (AC-6.1, AC-6.3): the "Homi" calendar is being removed,
   * it hasn't worked yet and Homi keeps trying, or Homi gave up. Null once it's gone.
   */
  removal: "going" | "retrying" | "gave_up" | null;
};

/**
 * What the Google Calendar screen shows (spec 013, contracts/routes.md), for
 * the signed-in adult and about them alone: another adult's account is never
 * here, and neither is a token.
 */
export async function getCalendarScreen(tx: Transaction): Promise<CalendarScreen> {
  const { member } = await requireAdult(tx);
  // The active one, or the one that ended last.
  const latest = await tx
    .selectFrom("google.calendar_connections")
    .select([
      "google_email",
      "last_synced_at",
      "failing_since",
      "last_error",
      "ended_at",
      "ended_reason",
      "removal",
    ])
    .where("member_id", "=", member.id)
    .where("deleted_at", "is", null)
    .orderBy("ended_at", (order) => order.desc().nullsFirst())
    .limit(1)
    .executeTakeFirst();
  if (!latest) return { connected: null, stopped: null, removal: null };
  if (latest.ended_at) {
    return {
      connected: null,
      stopped: stoppedBy(latest.ended_reason),
      removal: removalOf(latest.removal, latest.last_error),
    };
  }
  return {
    connected: {
      email: latest.google_email,
      progress: progressOf(latest.last_synced_at, latest.failing_since),
    },
    stopped: null,
    removal: null,
  };
}

/** A code left from a sync that was failing counts too: Google is away then as well. */
function removalOf(removal: string | null, lastError: string | null): CalendarScreen["removal"] {
  if (removal === "pending") return lastError ? "retrying" : "going";
  // Google may have made one that Homi never heard of (research R5).
  return removal === "gave_up" || lastError === CALENDAR_UNSURE ? "gave_up" : null;
}

const stoppedBy = (reason: string | null) =>
  reason === "calendar_gone" || reason === "access_lost" ? reason : null;

function progressOf(workedAt: Date | null, failingSince: Date | null): CalendarProgress {
  if (failingSince) return { state: "failing", since: failingSince, workedAt };
  return workedAt ? { state: "worked", at: workedAt } : { state: "first" };
}

import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../current";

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
};

/**
 * What the Google Calendar screen shows (spec 013, contracts/routes.md), for
 * the signed-in adult and about them alone: another adult's account is never
 * here, and neither is a token.
 */
export async function getCalendarScreen(tx: Transaction): Promise<CalendarScreen> {
  const { member } = await requireAdult(tx);
  const active = await tx
    .selectFrom("google.calendar_connections")
    .select(["google_email", "last_synced_at", "failing_since"])
    .where("member_id", "=", member.id)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!active) return { connected: null };
  return {
    connected: {
      email: active.google_email,
      progress: progressOf(active.last_synced_at, active.failing_since),
    },
  };
}

function progressOf(workedAt: Date | null, failingSince: Date | null): CalendarProgress {
  if (failingSince) return { state: "failing", since: failingSince, workedAt };
  return workedAt ? { state: "worked", at: workedAt } : { state: "first" };
}

import type { GoogleFailure } from "./failure";

/**
 * What a calendar sync that didn't work means (spec 013, research R7's table;
 * AC-5.1–5.3). Pure: what to save is the answer, saving it is the caller's.
 */

/**
 * - `access_lost`: the adult withdrew Homi's access;
 * - `calendar_gone`: they deleted the "Homi" calendar;
 * - `entry_gone`: only this entry is gone, so it's made again;
 * - `temporary`: anything else. Trying again may work.
 */
export type CalendarFailure = "access_lost" | "calendar_gone" | "entry_gone" | "temporary";

/**
 * What Google's answer about an entry means. "Not found" is the same answer
 * for a deleted entry and a deleted calendar, so the caller looks at the
 * calendar itself first.
 */
export function calendarFailure(kind: GoogleFailure, calendarIsThere: boolean): CalendarFailure {
  if (kind !== "gone") return kind;
  return calendarIsThere ? "entry_gone" : "calendar_gone";
}

/** An outage this long is told to the adult (AC-5.3). */
export const HOURS_BEFORE_TELLING = 24;

/** The connection's failures in a row, as saved. */
export type FailingState = { failingSince: Date | null; toldAt: Date | null };

export type AfterCalendarFailure = FailingState & {
  /** End the connection and empty its token, since trying again can't help. */
  end: "access_lost" | "calendar_gone" | null;
  /** Tell the adult now. Once: an ended connection isn't tried again. */
  notify: boolean;
};

export function afterCalendarFailure(
  failure: Exclude<CalendarFailure, "entry_gone">,
  { failingSince, toldAt }: FailingState,
  now: Date,
): AfterCalendarFailure {
  // The first failure in a row counts; a complete sync clears it.
  const since = failingSince ?? now;
  const ends = failure === "temporary" ? null : failure;
  const lasted = now.getTime() - since.getTime() >= HOURS_BEFORE_TELLING * 3_600_000;
  const notify = ends !== null || (lasted && toldAt === null);
  return { end: ends, failingSince: since, toldAt: notify ? now : toldAt, notify };
}

/**
 * The code of a failure to make the calendar that may have made one all the
 * same (research R5). The sync waits before trying again, and the screen says
 * after disconnecting that a calendar may have to be deleted by hand.
 */
export const CALENDAR_UNSURE = "calendar_unsure";

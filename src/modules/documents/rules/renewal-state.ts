import { todayIn, type Day } from "@/lib/months";
import { zonedMoment } from "@/lib/zoned-time";
import { addDays } from "@/modules/tasks";

/**
 * Where a document's renewal stands (spec 010, research R2, R12). Pure: no
 * database, and "today" or "now" is always passed in, so every boundary is
 * tested with a fixed clock. Dates are days in the house's calendar
 * ("2027-03-31"); a document is valid through its expiry date.
 */

/** What these rules read from a document. */
export type RenewalDocument = {
  expiresOn: Day;
  leadDays: number;
  /** The expiry date its latest renewal task was made for, or null. */
  renewalFor: Day | null;
};

/** What these rules read from the document's latest renewal task, or null when it has none. */
export type RenewalTask = {
  status: "open" | "waiting" | "accepted" | "done" | "cancelled";
  deleted: boolean;
};

/** The list's groups (AC-3.1), by dates only. */
export type DocumentGroup = "renew_soon" | "later" | "expired";

/**
 * The line under a document (AC-3.2; research R2's table):
 * - `later`: before its window, with no open task;
 * - `open`: its renewal task is open, waiting or accepted;
 * - `waiting_for_date`: its task is done but no new expiry date was entered (AC-5.3);
 * - `cancelled`: its task was cancelled or deleted (AC-5.6);
 * - `due`: inside its window (or expired) with no task for this expiry date
 *   yet: the next job run, or the save itself, creates one.
 */
export type RenewalState = "later" | "open" | "waiting_for_date" | "cancelled" | "due";

const DAY_MS = 24 * 60 * 60 * 1000;

const dayNumber = (day: Day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));

/** The first day of the renewal window: the expiry date minus the lead time (AC-4.1). */
export function windowStart(expiresOn: Day, leadDays: number): Day {
  return addDays(expiresOn, -leadDays);
}

/** Whether today is inside the renewal window, or past the expiry date (AC-4.2). */
export function isInsideWindow(today: Day, document: Omit<RenewalDocument, "renewalFor">): boolean {
  return today >= windowStart(document.expiresOn, document.leadDays);
}

/**
 * The list's group (AC-3.1): "Expired" from the day after the expiry date,
 * "Renew soon" from the window's first day, "Later" before it.
 */
export function groupOf(today: Day, document: Omit<RenewalDocument, "renewalFor">): DocumentGroup {
  if (document.expiresOn < today) return "expired";
  return isInsideWindow(today, document) ? "renew_soon" : "later";
}

/** Days from today to the expiry date: 12 for "in 12 days", 0 on the day, −3 for "expired 3 days ago". */
export function daysToExpiry(today: Day, expiresOn: Day): number {
  return Math.round((dayNumber(expiresOn) - dayNumber(today)) / DAY_MS);
}

/** Whether a task is still to be done: open, waiting or accepted, and not deleted. */
function isOpen(task: RenewalTask | null): boolean {
  return task !== null && !task.deleted && task.status !== "done" && task.status !== "cancelled";
}

/**
 * Where the renewal stands (research R2), from the document and its latest
 * renewal task. A deleted task counts as cancelled.
 */
export function renewalState(
  today: Day,
  document: RenewalDocument,
  task: RenewalTask | null,
): RenewalState {
  if (isOpen(task)) return "open";
  if (document.renewalFor === document.expiresOn) {
    if (task !== null && !task.deleted && task.status === "done") return "waiting_for_date";
    // Cancelled, deleted, or gone (an erased member's task): nobody is on it.
    return "cancelled";
  }
  return isInsideWindow(today, document) ? "due" : "later";
}

/** "Remind me tomorrow" and "Remind me in a week" (research R6). */
export const SNOOZE_DAYS = [1, 7] as const;
export type SnoozeDays = (typeof SNOOZE_DAYS)[number];

/** When a snooze tapped at `now` comes back: 09:00 house time, `days` from today (research R6). */
export function snoozeTime(now: Date, timeZone: string, days: SnoozeDays): Date {
  return zonedMoment(addDays(todayIn(timeZone, now), days), "09:00", timeZone);
}

/**
 * The snoozes still offered at `now` (AC-9.5): a button is left out when it
 * would come back on or after the expiry date. So "in a week" goes in the
 * last 7 days before it, and "tomorrow" the day before it.
 */
export function snoozesThatFit(now: Date, expiresOn: Day, timeZone: string): SnoozeDays[] {
  const today = todayIn(timeZone, now);
  return SNOOZE_DAYS.filter((days) => addDays(today, days) < expiresOn);
}

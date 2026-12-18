import type { Day } from "@/lib/months";
import { localDayAndTime, zonedMoment } from "@/lib/zoned-time";

import { addDays } from "./calendar-layout";

/** A reminder choice (spec 008, AC-4.1, AC-4.3; data-model.md). */
export const REMINDERS = [
  "none",
  "at_time",
  "hour_before",
  "day_before",
  "two_days_before",
  "week_before",
] as const;
export type Reminder = (typeof REMINDERS)[number];

/** The house's default when it chose none (AC-4.5). */
export const DEFAULT_REMINDER: Reminder = "day_before";

/** When a reminder for a date without a time comes, house time (AC-4.4). */
export const UNDATED_REMINDER_TIME = "09:00";

const DAYS_BEFORE: Partial<Record<Reminder, number>> = {
  at_time: 0,
  day_before: 1,
  two_days_before: 2,
  week_before: 7,
};

/**
 * What a reminder is about: a moment (an appointment, a time-slot event), a
 * date without a time (a to-do's due date, an all-day or multi-day event's
 * first day), or nothing (a to-do with no due date).
 */
export type RemindOf = { startsAt: Date } | { day: Day } | null;

/**
 * When a reminder comes (spec 008, research R9), or null when there is none:
 * "None", or a to-do with no due date.
 *
 * - A moment: at the time, an hour before, or at the same time 1, 2 or 7
 *   days before, on the house's clocks (so a summer-time change between
 *   doesn't move it).
 * - A date: 09:00 house time on the day, or 1, 2 or 7 days before (AC-4.4).
 *   "1 hour before" is only offered with a time; on a date it counts as
 *   "at the time" (a task that became a to-do keeps its choice).
 */
export function remindAt(of: RemindOf, reminder: Reminder, timeZone: string): Date | null {
  if (of === null || reminder === "none") return null;
  if ("startsAt" in of) {
    if (reminder === "hour_before") return new Date(of.startsAt.getTime() - 60 * 60 * 1000);
    const { day, time } = localDayAndTime(of.startsAt, timeZone);
    return zonedMoment(addDays(day, -DAYS_BEFORE[reminder]!), time, timeZone);
  }
  const days = DAYS_BEFORE[reminder] ?? 0;
  return zonedMoment(addDays(of.day, -days), UNDATED_REMINDER_TIME, timeZone);
}

import { addMonths, isDay, lastDayOf, monthOf, type Day } from "@/lib/months";

import type { RepeatRule } from "../schemas";
import { addDays, weekdayOf, weekStartOf } from "./calendar-layout";

/**
 * The dates a repeating task falls on, and whose turn each one is (spec 007,
 * research R5; AC-9.1, AC-9.4, SC-004). Pure: no database.
 *
 * Everything here is a plain day in the house's calendar ("2027-03-31"), as
 * the database's `series.starts_on` and `tasks.occurs_on` are. A day has no
 * time zone, so summer time can't move a date. The time of an appointment is
 * added afterwards, on the house's clocks, by `zonedMoment` (times.ts).
 *
 * How the rule reads:
 * - **The first date** (`startsOn`) is the earliest a date can be. Only dates
 *   the rule gives count: a weekly rule "on Mondays" that starts on a Sunday
 *   has its first occurrence the next day.
 * - **Every N** counts from the first date: every N days from it, every N
 *   weeks from its week (weeks start on Sunday, as on the calendar), every N
 *   months from its month, every N years from its year.
 * - **A month without the day** ("the 31st", "the fifth Tuesday", 29 February
 *   in a yearly rule) has no date that time, and it doesn't count towards
 *   "after N times" (spec edge case).
 * - **The end**: on a date (`endsOn`, that day included), after a number of
 *   times (`endCount`), or never. When both are set ("from now on" ended a
 *   counted series), the earlier one ends it.
 */

/** One date of a series and its number: 0 for the first date, 1 for the next… */
export type Occurrence = { day: Day; number: number };

/**
 * The occurrences that fall from `from` to `to` (both included), numbered
 * from the series' first date, so the numbers are the same whatever the range.
 */
export function occurrenceDates(rule: RepeatRule, from: Day, to: Day): Occurrence[] {
  for (const day of [rule.startsOn, from, to, rule.endsOn]) {
    if (day !== undefined && !isDay(day)) throw new RangeError(`Not a day: ${day}`);
  }
  const last = rule.endsOn !== undefined && rule.endsOn < to ? rule.endsOn : to;
  const found: Occurrence[] = [];
  let number = 0;
  // One period (a day, a week, a month or a year) at a time, every N of them.
  for (let period = 0; ; period += 1) {
    const start = periodStart(rule, period);
    if (start > last) break;
    for (const day of datesInPeriod(rule, start)) {
      if (day < rule.startsOn) continue;
      if (day > last) return found;
      if (rule.endCount !== undefined && number >= rule.endCount) return found;
      if (day >= from) found.push({ day, number });
      number += 1;
    }
  }
  return found;
}

/**
 * Whose turn the occurrence numbered `n` is: `rotation` lists the members
 * still in the rotation, in their order, and the turn goes to position
 * `n mod k` (AC-9.4). With no one left in it, nobody's (the task is Open).
 */
export function rotationAssignee<T>(n: number, rotation: readonly T[]): T | null {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`Not an occurrence number: ${n}`);
  if (rotation.length === 0) return null;
  return rotation[n % rotation.length]!;
}

/** The first day of the `index`-th period the rule repeats in (every N, from the first date). */
function periodStart(rule: RepeatRule, index: number): Day {
  const step = index * rule.interval;
  switch (rule.frequency) {
    case "daily":
      return addDays(rule.startsOn, step);
    case "weekly":
      return addDays(weekStartOf(rule.startsOn), step * 7);
    case "monthly":
      return `${addMonths(monthOf(rule.startsOn), step)}-01`;
    case "yearly":
      return `${String(year(rule.startsOn) + step).padStart(4, "0")}-01-01`;
  }
}

/** The rule's dates inside the period that starts on `start`, earliest first. */
function datesInPeriod(rule: RepeatRule, start: Day): Day[] {
  switch (rule.frequency) {
    case "daily":
      return [start];
    case "weekly":
      return [...(rule.weekdays ?? [])].sort((a, b) => a - b).map((day) => addDays(start, day));
    case "monthly": {
      const day =
        rule.monthDay !== undefined
          ? dayOfMonth(start, rule.monthDay)
          : nthWeekday(start, rule.monthWeek ?? 1, rule.monthWeekday ?? 0);
      return day === null ? [] : [day];
    }
    case "yearly": {
      const day = `${start.slice(0, 4)}${rule.startsOn.slice(4)}`;
      return isDay(day) ? [day] : [];
    }
  }
}

/** The month's `date`-th day, or null when the month is too short ("the 31st" in April). */
function dayOfMonth(firstOfMonth: Day, date: number): Day | null {
  const day = `${firstOfMonth.slice(0, 8)}${String(date).padStart(2, "0")}`;
  return isDay(day) ? day : null;
}

/** The month's `week`-th `weekday` ("the second Tuesday"), or null when it has none (a fifth one). */
function nthWeekday(firstOfMonth: Day, week: number, weekday: number): Day | null {
  const first = addDays(firstOfMonth, (weekday - weekdayOf(firstOfMonth) + 7) % 7);
  const day = addDays(first, (week - 1) * 7);
  return day <= lastDayOf(monthOf(firstOfMonth)) ? day : null;
}

function year(day: Day): number {
  return Number(day.slice(0, 4));
}

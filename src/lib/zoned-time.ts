import type { Day } from "@/lib/months";

/**
 * Times in the house's time zone (spec 007, research R4). People type a date
 * and a time as the house's clocks show them; the database keeps the moment
 * in UTC. Pure: no database. Uses the platform's own time-zone data (Intl),
 * so summer time follows the house's zone.
 *
 * Moved here from the tasks module in spec 008 (T002), so notifications'
 * quiet hours use the same rules without importing tasks.
 */

/** A time of day, "16:00" (24-hour). */
export type Time = string;

/** The date and time a moment shows on the house's clocks. */
export function localDayAndTime(moment: Date, timeZone: string): { day: Day; time: Time } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(moment);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((each) => each.type === type)?.value ?? "";
  return {
    day: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}

/** How many minutes the zone's clocks are ahead of UTC at a moment. */
function offsetMinutes(moment: Date, timeZone: string): number {
  const { day, time } = localDayAndTime(moment, timeZone);
  const asIfUtc = Date.parse(`${day}T${time}:00Z`);
  const wholeMinute = Math.floor(moment.getTime() / 60_000) * 60_000;
  return Math.round((asIfUtc - wholeMinute) / 60_000);
}

/**
 * The moment a date and time on the house's clocks stand for.
 *
 * - A time that happens twice (the hour the clocks go back) is the first of
 *   the two, still in summer time.
 * - A time that doesn't happen (the hour the clocks skip) moves on by the
 *   hour skipped: 02:30 on the night summer time starts is 03:30.
 */
export function zonedMoment(day: Day, time: Time, timeZone: string): Date {
  const asIfUtc = Date.parse(`${day}T${time}:00Z`);
  // Try the zone's offsets the day before and the day after, so both sides
  // of a clock change that day are tried.
  const candidates = [-24, -12, 0, 12, 24].map((hours) => {
    const offset = offsetMinutes(new Date(asIfUtc - hours * 3_600_000), timeZone);
    return asIfUtc - offset * 60_000;
  });
  const exact = candidates
    .filter((moment) => {
      const shown = localDayAndTime(new Date(moment), timeZone);
      return shown.day === day && shown.time === time;
    })
    .sort((a, b) => a - b);
  if (exact.length > 0) return new Date(exact[0]!);
  // Skipped by the clocks: the offset before the change, which lands after the gap.
  const before = offsetMinutes(new Date(asIfUtc - 12 * 3_600_000), timeZone);
  return new Date(asIfUtc - before * 60_000);
}

/** Whether two moments fall on the same date on the house's clocks. */
export function sameLocalDay(a: Date, b: Date, timeZone: string): boolean {
  return localDayAndTime(a, timeZone).day === localDayAndTime(b, timeZone).day;
}

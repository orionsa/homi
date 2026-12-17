import type { Day } from "@/lib/months";
import { localDayAndTime, zonedMoment } from "@/lib/zoned-time";

/**
 * Quiet hours (spec 008, AC-5.3, AC-5.4, AC-5.7; research R8). Pure: no
 * database.
 *
 * A period repeats every week, on the house's clocks:
 * - "every day" (no days) from a time to a time, which may cross midnight
 *   (22:00–07:00);
 * - from a day and time to a day and time, which may cross the week's end
 *   (Saturday 22:00 to Sunday 08:00).
 *
 * Overlapping and back-to-back periods count as one stretch. A moment inside
 * a stretch waits until the stretch ends; when the stretches cover the whole
 * week, it waits for ever ("never"): the notification stays in the list only.
 */
export type QuietPeriodRule = {
  /** 0 (Sunday) to 6, or null for every day (then `endDay` is null too). */
  startDay: number | null;
  /** "22:00" or "22:00:00" (as the database gives it). */
  startTime: string;
  endDay: number | null;
  endTime: string;
};

const DAY = 24 * 60;
const WEEK = 7 * DAY;

/** Minutes since midnight, from "22:00" or "22:00:00". */
function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
}

/** [start, end) in minutes of the week, Sunday 00:00 = 0; end may pass the week's end. */
type Stretch = { start: number; end: number };

/** Each period as stretches of the week: seven for an "every day" period, one otherwise. */
function stretchesOf(period: QuietPeriodRule): Stretch[] {
  const start = minutesOf(period.startTime);
  const end = minutesOf(period.endTime);
  if (period.startDay === null || period.endDay === null) {
    const length = (end - start + DAY) % DAY;
    if (length === 0) return [];
    return [0, 1, 2, 3, 4, 5, 6].map((day) => ({
      start: day * DAY + start,
      end: day * DAY + start + length,
    }));
  }
  const from = period.startDay * DAY + start;
  const length = (period.endDay * DAY + end - from + WEEK) % WEEK;
  if (length === 0) return [];
  return [{ start: from, end: from + length }];
}

/**
 * The stretches over two weeks, merged: overlapping and back-to-back ones
 * become one. Two weeks, so a stretch that crosses the week's end joins the
 * ones at the start of the next week.
 */
function mergedOverTwoWeeks(periods: readonly QuietPeriodRule[]): Stretch[] {
  const all = periods
    .flatMap(stretchesOf)
    .flatMap((stretch) => [stretch, { start: stretch.start + WEEK, end: stretch.end + WEEK }])
    .sort((a, b) => a.start - b.start);
  const merged: Stretch[] = [];
  for (const stretch of all) {
    const last = merged[merged.length - 1];
    if (last && stretch.start <= last.end) {
      last.end = Math.max(last.end, stretch.end);
    } else {
      merged.push({ ...stretch });
    }
  }
  return merged;
}

/** A date some days later, "2026-12-31" + 1 = "2027-01-01". */
function addDays(day: Day, count: number): Day {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
}

/** 0 (Sunday) to 6 for a date. */
function weekdayOf(day: Day): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/**
 * When the quiet stretch around `now` ends, on the house's clocks:
 * - `null` when `now` isn't quiet (a notification goes at once);
 * - a moment when it is (the notification waits until then);
 * - `"never"` when the periods cover the whole week.
 *
 * A stretch includes its start and not its end: at 07:00 a 22:00–07:00
 * period is over.
 */
export function quietUntil(
  periods: readonly QuietPeriodRule[],
  now: Date,
  timeZone: string,
): Date | null | "never" {
  const merged = mergedOverTwoWeeks(periods);
  if (merged.some((stretch) => stretch.end - stretch.start >= WEEK)) return "never";

  const { day, time } = localDayAndTime(now, timeZone);
  const seconds = (now.getTime() % 60_000) / 60_000;
  const minuteOfWeek = weekdayOf(day) * DAY + minutesOf(time) + seconds;

  // In the second week too, for a stretch that began before the week's end.
  const around = merged.find(
    (stretch) =>
      (minuteOfWeek >= stretch.start && minuteOfWeek < stretch.end) ||
      (minuteOfWeek + WEEK >= stretch.start && minuteOfWeek + WEEK < stretch.end),
  );
  if (!around) return null;

  // The end as a date and time on the house's clocks, counted from today.
  const startOfToday = weekdayOf(day) * DAY;
  const fromToday =
    minuteOfWeek >= around.start && minuteOfWeek < around.end
      ? around.end - startOfToday
      : around.end - WEEK - startOfToday;
  const endDay = addDays(day, Math.floor(fromToday / DAY));
  const endMinute = fromToday - Math.floor(fromToday / DAY) * DAY;
  const endTime = `${String(Math.floor(endMinute / 60)).padStart(2, "0")}:${String(endMinute % 60).padStart(2, "0")}`;
  return zonedMoment(endDay, endTime, timeZone);
}

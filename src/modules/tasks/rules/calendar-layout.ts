import type { Day, Month } from "@/lib/months";

/**
 * Where things go on the calendar (spec 007, research R7; decision #77).
 * Pure: plain calendar days ("YYYY-MM-DD"), no time zones, no database. The
 * page turns tasks and events into items and hands the result to
 * `CalendarWeek` or `CalendarMonth`, which only draw.
 *
 * - Weeks start on Sunday (AC-5.1).
 * - An all-day or multi-day event is one bar across its days, on the same
 *   row for the whole week, broken at the week's edge (AC-5.4).
 * - Each day lists its bars, then its to-dos, then its timed items in time
 *   order (AC-5.2, AC-5.3).
 * - In the month, a day shows at most two things and "+N more" (AC-5.6); a
 *   day keeps room only for the bar rows it uses.
 */

/** What the layout needs to know about an item; anything else rides along. */
export type CalendarItem = {
  id: string;
  /** A bar across days (all-day and multi-day events), a to-do, or something at a time. */
  kind: "bar" | "todo" | "timed";
  /** Its first day. */
  startDay: Day;
  /** Its last day, for bars (the same day for one-day bars). Ignored for the others. */
  endDay?: Day;
  /** "16:00", for timed items: they're listed in this order. */
  startTime?: string;
};

/** One bar's piece inside one week. */
export type BarSegment<T extends CalendarItem> = {
  item: T;
  /** The row it's drawn on in this week, from 0; the same on each of its days. */
  row: number;
  /** Its first day in this week, 0 (Sunday) – 6. */
  startIndex: number;
  /** How many days it covers in this week, 1–7. */
  span: number;
  /** It started before this week. */
  continuesBefore: boolean;
  /** It goes on after this week. */
  continuesAfter: boolean;
};

export type DayLayout<T extends CalendarItem> = {
  day: Day;
  /** The bars covering this day, by row. */
  bars: BarSegment<T>[];
  todos: T[];
  /** In time order. */
  timed: T[];
};

export type WeekLayout<T extends CalendarItem> = {
  /** Its Sunday. */
  start: Day;
  days: DayLayout<T>[];
  /** Every bar piece in the week, by row then first day. */
  bars: BarSegment<T>[];
  /** How many bar rows the week needs. */
  rows: number;
};

export type MonthDayLayout<T extends CalendarItem> = DayLayout<T> & {
  /** Whether the day is in the month shown (the grid's first and last weeks reach into others). */
  inMonth: boolean;
  /**
   * The bar rows this day keeps: up to its lowest drawn bar, so its bars line
   * up with their other days; 0 when no bar is drawn on it.
   */
  barRows: number;
  /** The to-dos and timed items that fit, after the day's bar rows. */
  shown: T[];
  /** How many of the day's things don't fit: hidden bars and items. */
  more: number;
  /** Everything on the day in order, for the day's sheet: bars, to-dos, timed. */
  all: T[];
};

export type MonthLayout<T extends CalendarItem> = {
  month: Month;
  weeks: (Omit<WeekLayout<T>, "days" | "bars"> & {
    days: MonthDayLayout<T>[];
    /** The bars drawn: those on the rows that fit. */
    bars: BarSegment<T>[];
  })[];
};

/** At most this many things in a day of the month (research R7). */
export const MONTH_ITEMS_PER_DAY = 2;

const DAY_MS = 24 * 60 * 60 * 1000;

function toTime(day: Day): number {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, date);
}

function fromTime(time: number): Day {
  return new Date(time).toISOString().slice(0, 10);
}

/** The day `count` days after `day` (before, when negative). */
export function addDays(day: Day, count: number): Day {
  return fromTime(toTime(day) + count * DAY_MS);
}

/** 0 for Sunday … 6 for Saturday. */
export function weekdayOf(day: Day): number {
  return new Date(toTime(day)).getUTCDay();
}

/** The Sunday on or before `day` (AC-5.1). */
export function weekStartOf(day: Day): Day {
  return addDays(day, -weekdayOf(day));
}

/** The seven days of the week starting on `start`. */
export function daysOfWeek(start: Day): Day[] {
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

/** The Sundays of the weeks the month's grid shows: from the week of the 1st to the week of the last day. */
export function weeksOfMonth(month: Month): Day[] {
  const first = `${month}-01`;
  const [year, number] = month.split("-").map(Number) as [number, number];
  const last = fromTime(Date.UTC(year, number, 0));
  const weeks: Day[] = [];
  for (let start = weekStartOf(first); start <= last; start = addDays(start, 7)) {
    weeks.push(start);
  }
  return weeks;
}

/** Bars first by their first day, longer ones first, then by id, so rows don't jump about. */
function barOrder<T extends CalendarItem>(a: T, b: T): number {
  const end = (item: T) => item.endDay ?? item.startDay;
  return (
    a.startDay.localeCompare(b.startDay) || end(b).localeCompare(end(a)) || a.id.localeCompare(b.id)
  );
}

function timeOrder<T extends CalendarItem>(a: T, b: T): number {
  return (a.startTime ?? "").localeCompare(b.startTime ?? "") || a.id.localeCompare(b.id);
}

/** Lays out one week, starting on `start` (a Sunday). Items outside the week are left out. */
export function layoutWeek<T extends CalendarItem>(items: readonly T[], start: Day): WeekLayout<T> {
  const days = daysOfWeek(start);
  const last = days[6]!;

  // Bars: each on the lowest row that's free on all its days in this week.
  const taken: boolean[][] = [];
  const bars: BarSegment<T>[] = [];
  for (const item of items.filter((each) => each.kind === "bar").sort(barOrder)) {
    const end = item.endDay ?? item.startDay;
    // A bar that ends before it starts is a mistake upstream: leave it out rather than draw nonsense.
    if (end < item.startDay) continue;
    if (end < start || item.startDay > last) continue;
    const first = item.startDay < start ? start : item.startDay;
    const final = end > last ? last : end;
    const startIndex = days.indexOf(first);
    const span = days.indexOf(final) - startIndex + 1;
    let row = 0;
    while (taken[row]?.slice(startIndex, startIndex + span).some(Boolean)) row += 1;
    taken[row] ??= Array<boolean>(7).fill(false);
    for (let index = startIndex; index < startIndex + span; index += 1) taken[row]![index] = true;
    bars.push({
      item,
      row,
      startIndex,
      span,
      continuesBefore: item.startDay < start,
      continuesAfter: end > last,
    });
  }
  bars.sort((a, b) => a.row - b.row || a.startIndex - b.startIndex);

  return {
    start,
    bars,
    rows: taken.length,
    days: days.map((day, index) => ({
      day,
      bars: bars.filter((bar) => bar.startIndex <= index && index < bar.startIndex + bar.span),
      todos: items
        .filter((item) => item.kind === "todo" && item.startDay === day)
        .sort((a, b) => a.id.localeCompare(b.id)),
      timed: items.filter((item) => item.kind === "timed" && item.startDay === day).sort(timeOrder),
    })),
  };
}

/**
 * Lays out a month's grid: its weeks from Sunday, the bars on the rows that
 * fit, and for each day what fits after them and how many more there are.
 */
export function layoutMonth<T extends CalendarItem>(
  items: readonly T[],
  month: Month,
  perDay: number = MONTH_ITEMS_PER_DAY,
): MonthLayout<T> {
  return {
    month,
    weeks: weeksOfMonth(month).map((start) => {
      const week = layoutWeek(items, start);
      // The bar rows that fit; each day keeps only the rows down to its own lowest bar.
      const barRows = Math.min(week.rows, perDay);
      return {
        start: week.start,
        rows: barRows,
        bars: week.bars.filter((bar) => bar.row < barRows),
        days: week.days.map((day) => {
          const drawn = day.bars.filter((bar) => bar.row < barRows);
          const dayRows = drawn.length === 0 ? 0 : Math.max(...drawn.map((bar) => bar.row)) + 1;
          const singles = [...day.todos, ...day.timed];
          const shown = singles.slice(0, Math.max(0, perDay - dayRows));
          const hiddenBars = day.bars.length - drawn.length;
          return {
            ...day,
            inMonth: day.day.startsWith(month),
            barRows: dayRows,
            shown,
            more: hiddenBars + singles.length - shown.length,
            all: [...day.bars.map((bar) => bar.item), ...singles],
          };
        }),
      };
    }),
  };
}

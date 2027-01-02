import { isDay, type Day } from "@/lib/months";
import { localDayAndTime } from "@/lib/zoned-time";

import { WEEKDAYS, type ReadDay } from "../reading/schema";

/**
 * Which day the message means, in the house's calendar (spec 016, AC-2.3).
 * Pure. `now` is when the message was sent.
 */
export type DayContext = {
  now: Date;
  timeZone: string;
  /** Something to do is still to come; something paid for is already behind. */
  looks: "ahead" | "back";
  /** The time of day, when it's known: today's weekday counts only until then. */
  time?: string | null;
};

/** The day, null when none was said, or "invalid" for one that doesn't exist (AC-6.2). */
export function dayOf(read: ReadDay, context: DayContext): Day | null | "invalid" {
  const now = localDayAndTime(context.now, context.timeZone);
  switch (read.kind) {
    case "not-said":
      return null;
    case "in-days":
      return addDays(now.day, read.days);
    case "weekday": {
      const wanted = WEEKDAYS.indexOf(read.weekday);
      const today = weekdayOf(now.day);
      // The week starts on Sunday.
      if (read.nextWeek) return addDays(now.day, 7 - today + wanted);
      if (context.looks === "back") return addDays(now.day, -((today - wanted + 7) % 7));
      const ahead = (wanted - today + 7) % 7;
      const passed = ahead === 0 && Boolean(context.time) && context.time! <= now.time;
      return addDays(now.day, passed ? 7 : ahead);
    }
    case "date":
      return dateOf(read, now.day, context.looks);
  }
}

/** A day and a month: with no year, the nearest one still to come, or already behind. */
function dateOf(
  { day, month, year }: { day: number; month: number; year: number },
  today: Day,
  looks: "ahead" | "back",
): Day | "invalid" {
  if (year !== 0) {
    const full = text(year < 100 ? 2000 + year : year, month, day);
    return isDay(full) ? full : "invalid";
  }
  const thisYear = Number(today.slice(0, 4));
  // Eight years, so 29 February is found too.
  for (let step = 0; step <= 8; step++) {
    const found = text(looks === "ahead" ? thisYear + step : thisYear - step, month, day);
    if (isDay(found) && (looks === "ahead" ? found >= today : found <= today)) return found;
  }
  return "invalid";
}

const pad = (number: number, length: number) => String(number).padStart(length, "0");
const text = (year: number, month: number, day: number): Day =>
  `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;

const asUtc = (day: Day) => new Date(`${day}T00:00:00Z`);
/** 0 is Sunday. */
const weekdayOf = (day: Day) => asUtc(day).getUTCDay();

export function addDays(day: Day, count: number): Day {
  return new Date(asUtc(day).getTime() + count * 86_400_000).toISOString().slice(0, 10);
}

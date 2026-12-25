import type { Day } from "@/lib/months";
import { localDayAndTime, type Time } from "@/lib/zoned-time";
import type { MemberColor, SummaryPerson, TimelineSlot } from "@/ui";

/**
 * Today's summary card (spec 012, AC-3.3, AC-3.4, AC-3.6;
 * contracts/summary-cards.md "Today"), worked out from the very things the
 * "Today" section lists. Pure, and light enough for the browser, where it
 * runs again each minute (TodaySummary.tsx).
 */

/** One thing on Today, as the card needs it. In Today's own order. */
export type TodayThing = {
  /** Its page. */
  href: string;
  title: string;
  /** An appointment's or timed event's start and end, in milliseconds; null for everything else. */
  startsAt: number | null;
  endsAt: number | null;
  /** An appointment's assignee's colour; null for one nobody has, and for an event. */
  color: MemberColor | null;
  /** Whose it is, with avatars. */
  people: SummaryPerson[];
  /** Guests taking part, who have no avatar. */
  guests: string[];
  /** Everyone in words, guests included. */
  names: string[];
};

export type DayBars = {
  slots: TimelineSlot[];
  nowIndex: number | null;
  startLabel: Time;
  endLabel: Time;
};

export type TodaySummary =
  | {
      kind: "next";
      thing: TodayThing;
      /** Whole minutes until it starts, when that's an hour or less; null when later. */
      minutes: number | null;
      time: Time;
      /** How many others start at the same moment. */
      more: number;
      bars: DayBars;
    }
  | {
      kind: "rest";
      /** The things without a time: to-dos, overdue ones, all-day events. */
      count: number;
      bars: DayBars;
    };

const MINUTE = 60_000;
/** Starting within this many minutes, the card counts down. */
const COUNTDOWN = 60;

export function todaySummary(
  things: readonly TodayThing[],
  now: number,
  timeZone: string,
): TodaySummary | null {
  const bars = dayBars(things, now, timeZone);
  const next = things.find((thing) => thing.startsAt !== null && thing.startsAt > now);
  if (next) {
    const start = next.startsAt!;
    const minutes = Math.ceil((start - now) / MINUTE);
    return {
      kind: "next",
      thing: next,
      minutes: minutes <= COUNTDOWN ? minutes : null,
      time: localDayAndTime(new Date(start), timeZone).time,
      more: things.filter((thing) => thing.startsAt === start).length - 1,
      bars,
    };
  }
  const count = things.filter((thing) => thing.startsAt === null).length;
  return count > 0 ? { kind: "rest", count, bars } : null;
}

const SLOT = 30;
const DAY_START = 7 * 60;
const DAY_END = 22 * 60;
const MIDNIGHT = 24 * 60;

/**
 * The day by the half hour on the house's clocks, 07:00–22:00 and longer, to
 * the whole hour, when something is outside. It goes by what the clocks show,
 * so on the night they change a repeated hour is drawn once and a skipped one
 * stays empty.
 */
export function dayBars(things: readonly TodayThing[], now: number, timeZone: string): DayBars {
  const timed = things
    .filter((thing) => thing.startsAt !== null)
    .map((thing) => ({ ...clockSpan(thing.startsAt!, thing.endsAt, timeZone), thing }));
  const from = Math.min(DAY_START, ...timed.map(({ start }) => Math.floor(start / 60) * 60));
  const to = Math.max(DAY_END, ...timed.map(({ end }) => Math.ceil(end / 60) * 60));
  const slots = Array.from({ length: (to - from) / SLOT }, (_, index): TimelineSlot => {
    const slot = from + index * SLOT;
    // Two at once: the first in Today's order.
    const on = timed.find(({ start, end }) => start < slot + SLOT && end > slot);
    return on ? (on.thing.color ?? "neutral") : null;
  });
  const nowSlot = Math.floor((minutesOf(clock(now, timeZone).time) - from) / SLOT);
  return {
    slots,
    nowIndex: nowSlot >= 0 && nowSlot < slots.length ? nowSlot : null,
    startLabel: timeOf(from),
    endLabel: timeOf(to),
  };
}

/** From when to when, in minutes since midnight. Without an end: only the half hour it starts in. */
function clockSpan(startsAt: number, endsAt: number | null, timeZone: string) {
  const first = clock(startsAt, timeZone);
  const start = minutesOf(first.time);
  if (endsAt !== null && endsAt > startsAt) {
    const last = clock(endsAt, timeZone);
    // Into the next day: drawn up to midnight.
    const end = last.day === first.day ? minutesOf(last.time) : MIDNIGHT;
    if (end > start) return { start, end };
  }
  return { start, end: (Math.floor(start / SLOT) + 1) * SLOT };
}

const clock = (moment: number, timeZone: string): { day: Day; time: Time } =>
  localDayAndTime(new Date(moment), timeZone);

function minutesOf(time: Time): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

function timeOf(minutes: number): Time {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}

import { createHash } from "node:crypto";

import type { Day } from "@/lib/months";

/**
 * What Homi writes in an adult's "Homi" calendar (spec 013,
 * contracts/calendar-entry.md): the title, the times, the location and a link,
 * and nothing else about the house (AC-2.1). Pure.
 */

/** An appointment or event that belongs in the adult's calendar. */
export type CalendarThing = {
  source: "task" | "event";
  id: string;
  title: string;
  location: string | null;
  /** When it was last saved in Homi, whatever changed. */
  savedAt: Date;
  time: { startsAt: Date; endsAt: Date | null } | { firstDay: Day; lastDay: Day };
};

type EntryTime = { dateTime: string; timeZone: string } | { date: Day };

/** Exactly the fields Google gets. An update replaces the whole entry. */
export type CalendarEntry = {
  id: string;
  status: "confirmed";
  summary: string;
  location?: string;
  description: string;
  start: EntryTime;
  end: EntryTime;
  transparency: "opaque" | "transparent";
  reminders: { useDefault: false; overrides: [] };
};

/** How long something without an end time takes up in the calendar (AC-2.3). */
const DEFAULT_LENGTH_MS = 60 * 60_000;

const PAGES = { task: "tasks", event: "events" } as const;

export function calendarEntry(
  thing: CalendarThing,
  { entryId, timeZone, appUrl }: { entryId: string; timeZone: string; appUrl: string },
): CalendarEntry {
  return {
    id: entryId,
    // Also what brings back an entry that was deleted in Google (AC-4.3).
    status: "confirmed",
    summary: thing.title,
    ...(thing.location === null ? {} : { location: thing.location }),
    description: new URL(`/${PAGES[thing.source]}/${thing.id}`, appUrl).href,
    ...entryTimes(thing, timeZone),
    // Homi's own reminders cover it (AC-2.5).
    reminders: { useDefault: false, overrides: [] },
  };
}

function entryTimes(
  { time }: CalendarThing,
  timeZone: string,
): Pick<CalendarEntry, "start" | "end" | "transparency"> {
  if ("firstDay" in time) {
    // Google's end date isn't part of the entry, so it's the day after the last.
    return {
      start: { date: time.firstDay },
      end: { date: dayAfter(time.lastDay) },
      // As Google does for all-day entries: a week's vacation doesn't block the week.
      transparency: "transparent",
    };
  }
  const endsAt = time.endsAt ?? new Date(time.startsAt.getTime() + DEFAULT_LENGTH_MS);
  return {
    start: { dateTime: time.startsAt.toISOString(), timeZone },
    end: { dateTime: endsAt.toISOString(), timeZone },
    transparency: "opaque",
  };
}

function dayAfter(day: Day): Day {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/**
 * Changes whenever the entry has to be sent again: when a field would differ,
 * or the thing was saved in Homi since, which puts back what was changed or
 * deleted in Google (AC-4.2, AC-4.3). The link isn't part of it: previews share
 * a database but not an address, and would keep overwriting each other.
 */
export function calendarEntryHash(thing: CalendarThing, timeZone: string): string {
  const { start, end, transparency } = entryTimes(thing, timeZone);
  return createHash("sha256")
    .update(
      JSON.stringify([
        thing.title,
        thing.location,
        start,
        end,
        transparency,
        thing.savedAt.toISOString(),
      ]),
    )
    .digest("hex");
}

import { describe, expect, it } from "vitest";

import { localDayAndTime, zonedMoment } from "@/lib/zoned-time";
import type { PersonalCalendarThing } from "@/modules/tasks";

import { calendarEntry, calendarEntryHash } from "./calendar-entry";

const ISRAEL = "Asia/Jerusalem";
const NEW_YORK = "America/New_York";
const ID = "5a000000-0000-4000-8000-000000000001";
const to = { entryId: "a1".repeat(16), timeZone: ISRAEL, appUrl: "https://homi.example" };

const dentist: PersonalCalendarThing = {
  source: "task",
  id: ID,
  title: "Dentist",
  location: "12 Herzl St",
  savedAt: new Date("2027-03-01T08:00:00Z"),
  time: {
    startsAt: new Date("2027-03-09T14:00:00Z"),
    endsAt: new Date("2027-03-09T14:45:00Z"),
  },
};
const vacation: PersonalCalendarThing = {
  ...dentist,
  source: "event",
  title: "Vacation",
  location: null,
  time: { firstDay: "2027-08-03", lastDay: "2027-08-09" },
};

describe("a calendar entry", () => {
  it("013 AC-2.1 an entry holds only the title, times, location and a link", () => {
    expect(calendarEntry(dentist, to)).toEqual({
      id: to.entryId,
      status: "confirmed",
      summary: "Dentist",
      location: "12 Herzl St",
      description: `https://homi.example/tasks/${ID}`,
      start: { dateTime: "2027-03-09T14:00:00.000Z", timeZone: ISRAEL },
      end: { dateTime: "2027-03-09T14:45:00.000Z", timeZone: ISRAEL },
      transparency: "opaque",
      reminders: { useDefault: false, overrides: [] },
    });
    // More than an entry needs, as a careless caller might pass it: none of it goes along.
    const more = { ...dentist, note: "secret note", assignee: "Yossi", photos: ["x"] };
    expect(calendarEntry(more, to)).toEqual(calendarEntry(dentist, to));
  });

  it("013 AC-2.1 an event links to its own page, and no location is no field", () => {
    const entry = calendarEntry(vacation, to);
    expect(entry.description).toBe(`https://homi.example/events/${ID}`);
    expect(entry).not.toHaveProperty("location");
  });

  it.each([
    // Summer time starts at 02:00 on 26 March 2027 in Israel, and on 14 March in New York.
    [ISRAEL, "2027-03-25", "2027-03-26"],
    [NEW_YORK, "2027-03-13", "2027-03-14"],
    // And ends on 31 October in Israel, and on 7 November in New York.
    [ISRAEL, "2027-10-30", "2027-10-31"],
    [NEW_YORK, "2027-11-06", "2027-11-07"],
  ])(
    "013 AC-2.2 the entry has the same start and end in the house's time zone, also across a clock change (%s, %s)",
    (timeZone, before, after) => {
      const offsets = [before, after].map((day) => {
        const time = {
          startsAt: zonedMoment(day, "16:00", timeZone),
          endsAt: zonedMoment(day, "17:30", timeZone),
        };
        const { start, end } = calendarEntry({ ...dentist, time }, { ...to, timeZone });
        const shown = [start, end].map((each) => {
          if (!("dateTime" in each)) return expect.unreachable("a timed entry");
          expect(each.timeZone).toBe(timeZone);
          return localDayAndTime(new Date(each.dateTime), timeZone);
        });
        expect(shown).toEqual([
          { day, time: "16:00" },
          { day, time: "17:30" },
        ]);
        return time.startsAt.getUTCHours();
      });
      // The clocks did change between the two days.
      expect(offsets[0]).not.toBe(offsets[1]);
    },
  );

  it("013 AC-2.3 an appointment or event with no end lasts 1 hour", () => {
    const time = { startsAt: new Date("2027-03-09T14:00:00Z"), endsAt: null };
    for (const source of ["task", "event"] as const) {
      expect(calendarEntry({ ...dentist, source, time }, to)).toMatchObject({
        start: { dateTime: "2027-03-09T14:00:00.000Z" },
        end: { dateTime: "2027-03-09T15:00:00.000Z" },
      });
    }
    expect(time.endsAt).toBeNull();
  });

  it.each([
    ["one day", "2027-08-03", "2027-08-03", "2027-08-04"],
    ["several days", "2027-08-03", "2027-08-09", "2027-08-10"],
    ["the end of a month", "2027-02-27", "2027-02-28", "2027-03-01"],
    ["the end of a year", "2027-12-31", "2027-12-31", "2028-01-01"],
    ["the day the clocks change", "2027-03-26", "2027-03-26", "2027-03-27"],
  ])(
    "013 AC-2.4 an all-day entry covers its first and last day: %s",
    (_, firstDay, lastDay, end) => {
      const entry = calendarEntry({ ...vacation, time: { firstDay, lastDay } }, to);
      expect([entry.start, entry.end]).toEqual([{ date: firstDay }, { date: end }]);
      expect(entry.transparency).toBe("transparent");
    },
  );

  it("013 AC-2.5 an entry has no reminder and no guests", () => {
    for (const thing of [dentist, vacation]) {
      const entry = calendarEntry(thing, to);
      expect(entry.reminders).toEqual({ useDefault: false, overrides: [] });
      expect(entry).not.toHaveProperty("attendees");
    }
  });
});

describe("the entry's hash", () => {
  const hash = calendarEntryHash(dentist, ISRAEL);

  it("is the same for the same thing, in the shape the database takes", () => {
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(calendarEntryHash(structuredClone(dentist), ISRAEL)).toBe(hash);
  });

  it("changes with every field, the time zone, and any save in Homi", () => {
    const start = { startsAt: new Date("2027-03-09T14:00:00Z") };
    const changed: [PersonalCalendarThing, string][] = [
      [{ ...dentist, title: "Dentist!" }, ISRAEL],
      [{ ...dentist, location: null }, ISRAEL],
      [{ ...dentist, savedAt: new Date("2027-03-01T08:00:01Z") }, ISRAEL],
      [{ ...dentist, time: { ...start, endsAt: new Date("2027-03-09T14:50:00Z") } }, ISRAEL],
      [{ ...dentist, time: { ...start, endsAt: null } }, ISRAEL],
      [{ ...dentist, time: { firstDay: "2027-03-09", lastDay: "2027-03-09" } }, ISRAEL],
      [{ ...dentist, time: { firstDay: "2027-03-09", lastDay: "2027-03-10" } }, ISRAEL],
      [dentist, NEW_YORK],
    ];
    const hashes = changed.map(([thing, zone]) => calendarEntryHash(thing, zone));
    expect(new Set([hash, ...hashes]).size).toBe(changed.length + 1);
  });
});

import { describe, expect, it } from "vitest";

import { afterCalendarFailure, calendarFailure } from "./calendar-failure";

const start = new Date("2027-03-10T10:00:00Z");
const hoursLater = (hours: number) => new Date(start.getTime() + hours * 3_600_000);
const fine = { failingSince: null, toldAt: null };

describe("what Google's answer means (research R7)", () => {
  it("an entry that isn't there is made again, unless the whole calendar is gone", () => {
    expect(calendarFailure("gone", true)).toBe("entry_gone");
    expect(calendarFailure("gone", false)).toBe("calendar_gone");
  });

  it("lost access and a busy Google are what they are", () => {
    for (const there of [true, false]) {
      expect(calendarFailure("access_lost", there)).toBe("access_lost");
      expect(calendarFailure("temporary", there)).toBe("temporary");
    }
  });
});

describe("after a failure", () => {
  it.each(["access_lost", "calendar_gone"] as const)(
    "%s ends the connection and tells the adult at once",
    (failure) => {
      expect(afterCalendarFailure(failure, fine, start)).toEqual({
        end: failure,
        failingSince: start,
        toldAt: start,
        notify: true,
      });
      // Also in an outage they were already told about: this is another thing.
      const told = { failingSince: start, toldAt: hoursLater(24) };
      expect(afterCalendarFailure(failure, told, hoursLater(30))).toMatchObject({
        end: failure,
        notify: true,
      });
    },
  );

  it("013 AC-5.3 a busy Google is retried, and the adult is told once after 24 hours", () => {
    let state: { failingSince: Date | null; toldAt: Date | null } = fine;
    const told: number[] = [];
    // Every 5 minutes for three days.
    for (let tries = 0; tries <= 3 * 24 * 12; tries += 1) {
      const now = hoursLater(tries / 12);
      const after = afterCalendarFailure("temporary", state, now);
      expect(after.end).toBeNull();
      expect(after.failingSince).toEqual(start);
      if (after.notify) told.push(tries / 12);
      state = after;
    }
    expect(told).toEqual([24]);
  });

  it("013 AC-5.3 a later outage, after a sync that worked, can tell again", () => {
    const later = hoursLater(100);
    const first = afterCalendarFailure("temporary", fine, later);
    expect(first).toMatchObject({ failingSince: later, notify: false });
    expect(afterCalendarFailure("temporary", first, hoursLater(124)).notify).toBe(true);
  });
});

import { describe, expect, it } from "vitest";

import { localDayAndTime, sameLocalDay, zonedMoment } from "./zoned-time";

// Spec 007, T009 (research R4): appointment times typed on the house's
// clocks and kept in UTC, around Israel's summer-time changes. In 2027
// summer time starts on Friday 26 March at 02:00 (to 03:00) and ends on
// Sunday 31 October at 02:00 (back to 01:00).

const ZONE = "Asia/Jerusalem";
const iso = (moment: Date) => moment.toISOString();

describe("a date and time on the house's clocks", () => {
  it("in winter is UTC+2, in summer UTC+3", () => {
    expect(iso(zonedMoment("2027-01-12", "16:00", ZONE))).toBe("2027-01-12T14:00:00.000Z");
    expect(iso(zonedMoment("2027-07-12", "16:00", ZONE))).toBe("2027-07-12T13:00:00.000Z");
  });

  it("the day summer time starts: before and after the change", () => {
    expect(iso(zonedMoment("2027-03-26", "01:30", ZONE))).toBe("2027-03-25T23:30:00.000Z");
    expect(iso(zonedMoment("2027-03-26", "16:00", ZONE))).toBe("2027-03-26T13:00:00.000Z");
    // 02:30 doesn't happen that night: it moves on to 03:30.
    expect(iso(zonedMoment("2027-03-26", "02:30", ZONE))).toBe("2027-03-26T00:30:00.000Z");
    expect(localDayAndTime(zonedMoment("2027-03-26", "02:30", ZONE), ZONE).time).toBe("03:30");
  });

  it("the day summer time ends: the hour that happens twice is the first one", () => {
    expect(iso(zonedMoment("2027-10-31", "01:30", ZONE))).toBe("2027-10-30T22:30:00.000Z");
    expect(iso(zonedMoment("2027-10-31", "16:00", ZONE))).toBe("2027-10-31T14:00:00.000Z");
  });

  it("midnight and the last minute of the day", () => {
    expect(iso(zonedMoment("2027-01-12", "00:00", ZONE))).toBe("2027-01-11T22:00:00.000Z");
    expect(iso(zonedMoment("2027-07-12", "23:59", ZONE))).toBe("2027-07-12T20:59:00.000Z");
  });

  it("goes back to the same date and time", () => {
    for (const [day, time] of [
      ["2027-01-12", "09:15"],
      ["2027-03-26", "04:00"],
      ["2027-10-31", "00:59"],
      ["2027-10-31", "03:00"],
    ] as const) {
      expect(localDayAndTime(zonedMoment(day, time, ZONE), ZONE)).toEqual({ day, time });
    }
  });

  it("knows whether two moments are on the same date there", () => {
    const evening = zonedMoment("2027-01-12", "23:30", ZONE);
    expect(sameLocalDay(evening, zonedMoment("2027-01-12", "08:00", ZONE), ZONE)).toBe(true);
    // 00:30 the next day there is still the 12th in UTC.
    const afterMidnight = zonedMoment("2027-01-13", "00:30", ZONE);
    expect(afterMidnight.toISOString().slice(0, 10)).toBe("2027-01-12");
    expect(sameLocalDay(evening, afterMidnight, ZONE)).toBe(false);
  });

  it("works for another zone too", () => {
    expect(iso(zonedMoment("2027-07-12", "16:00", "America/New_York"))).toBe(
      "2027-07-12T20:00:00.000Z",
    );
  });
});

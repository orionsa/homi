import { describe, expect, it } from "vitest";

import { zonedMoment } from "@/lib/zoned-time";

import { quietUntil, type QuietPeriodRule } from "./quiet";

const ZONE = "Asia/Jerusalem";

/** A moment on the house's clocks. 2026-12-20 is a Sunday. */
const at = (day: string, time: string) => zonedMoment(day, time, ZONE);

const everyNight: QuietPeriodRule = {
  startDay: null,
  startTime: "22:00",
  endDay: null,
  endTime: "07:00",
};
/** Friday 17:00 to Saturday 20:00. */
const shabbat: QuietPeriodRule = { startDay: 5, startTime: "17:00", endDay: 6, endTime: "20:00" };
/** Saturday 22:00 to Sunday 08:00: across the week's end. */
const weekEnd: QuietPeriodRule = { startDay: 6, startTime: "22:00", endDay: 0, endTime: "08:00" };

describe("quietUntil", () => {
  it("008 AC-5.3 a quiet period can be every day across midnight or from a day and time to a day and time", () => {
    // Every day 22:00–07:00, on a Tuesday night and the morning after.
    expect(quietUntil([everyNight], at("2026-12-22", "23:30"), ZONE)).toEqual(
      at("2026-12-23", "07:00"),
    );
    expect(quietUntil([everyNight], at("2026-12-23", "06:59"), ZONE)).toEqual(
      at("2026-12-23", "07:00"),
    );
    expect(quietUntil([everyNight], at("2026-12-22", "22:00"), ZONE)).toEqual(
      at("2026-12-23", "07:00"),
    );
    // Its start counts, its end doesn't.
    expect(quietUntil([everyNight], at("2026-12-23", "07:00"), ZONE)).toBeNull();
    expect(quietUntil([everyNight], at("2026-12-22", "21:59"), ZONE)).toBeNull();
    expect(quietUntil([everyNight], at("2026-12-22", "12:00"), ZONE)).toBeNull();

    // Friday 17:00 to Saturday 20:00.
    expect(quietUntil([shabbat], at("2026-12-25", "18:00"), ZONE)).toEqual(
      at("2026-12-26", "20:00"),
    );
    expect(quietUntil([shabbat], at("2026-12-26", "19:00"), ZONE)).toEqual(
      at("2026-12-26", "20:00"),
    );
    expect(quietUntil([shabbat], at("2026-12-25", "16:59"), ZONE)).toBeNull();
    expect(quietUntil([shabbat], at("2026-12-24", "18:00"), ZONE)).toBeNull();
  });

  it("008 AC-5.3 a day-and-time period crosses the week's end", () => {
    expect(quietUntil([weekEnd], at("2026-12-26", "23:00"), ZONE)).toEqual(
      at("2026-12-27", "08:00"),
    );
    expect(quietUntil([weekEnd], at("2026-12-27", "07:00"), ZONE)).toEqual(
      at("2026-12-27", "08:00"),
    );
    expect(quietUntil([weekEnd], at("2026-12-27", "08:00"), ZONE)).toBeNull();
    expect(quietUntil([weekEnd], at("2026-12-26", "21:00"), ZONE)).toBeNull();
  });

  it("008 AC-5.4 a moment inside a quiet period waits until the stretch ends", () => {
    // Friday evening: Shabbat, then the night, then Saturday 20:00–22:00
    // back to back, then the night again: one stretch until Sunday 07:00.
    const saturdayEvening: QuietPeriodRule = {
      startDay: 6,
      startTime: "20:00",
      endDay: 6,
      endTime: "22:00",
    };
    expect(
      quietUntil([everyNight, shabbat, saturdayEvening], at("2026-12-25", "18:00"), ZONE),
    ).toEqual(at("2026-12-27", "07:00"));
    // Overlapping periods: the later end counts.
    const lateNight: QuietPeriodRule = {
      startDay: null,
      startTime: "23:00",
      endDay: null,
      endTime: "09:00",
    };
    expect(quietUntil([everyNight, lateNight], at("2026-12-22", "22:30"), ZONE)).toEqual(
      at("2026-12-23", "09:00"),
    );
    // A gap between periods: only the one around the moment counts.
    const morning: QuietPeriodRule = {
      startDay: null,
      startTime: "08:00",
      endDay: null,
      endTime: "09:00",
    };
    expect(quietUntil([everyNight, morning], at("2026-12-23", "06:00"), ZONE)).toEqual(
      at("2026-12-23", "07:00"),
    );
    // No periods: never quiet.
    expect(quietUntil([], at("2026-12-23", "03:00"), ZONE)).toBeNull();
  });

  it("008 AC-5.4 periods that cover the whole week are quiet for ever", () => {
    const day: QuietPeriodRule = {
      startDay: null,
      startTime: "07:00",
      endDay: null,
      endTime: "22:00",
    };
    expect(quietUntil([everyNight, day], at("2026-12-22", "12:00"), ZONE)).toBe("never");
    // From Wednesday 22:00 round to Wednesday 21:00, and the hour left.
    const almostAll: QuietPeriodRule = {
      startDay: 3,
      startTime: "22:00",
      endDay: 3,
      endTime: "21:00",
    };
    const theHourLeft: QuietPeriodRule = {
      startDay: 3,
      startTime: "21:00",
      endDay: 3,
      endTime: "22:00",
    };
    expect(quietUntil([almostAll, theHourLeft], at("2026-12-22", "12:00"), ZONE)).toBe("never");
    // Without the hour left, it ends then.
    expect(quietUntil([almostAll], at("2026-12-22", "12:00"), ZONE)).toEqual(
      at("2026-12-23", "21:00"),
    );
    expect(quietUntil([almostAll], at("2026-12-23", "21:30"), ZONE)).toBeNull();
  });

  it("008 AC-5.7 quiet hours follow the house's clock across the summer-time changes", () => {
    // Summer time starts on Friday 27 March 2026 at 02:00 (clocks to 03:00):
    // 23:00 on Thursday is 21:00 UTC, and 07:00 on Friday is 04:00 UTC.
    expect(quietUntil([everyNight], new Date("2026-03-26T21:00:00Z"), ZONE)).toEqual(
      new Date("2026-03-27T04:00:00Z"),
    );
    // It ends on Sunday 25 October 2026 at 02:00 (clocks back to 01:00):
    // 23:00 on Saturday is 20:00 UTC, and 07:00 on Sunday is 05:00 UTC.
    expect(quietUntil([everyNight], new Date("2026-10-24T20:00:00Z"), ZONE)).toEqual(
      new Date("2026-10-25T05:00:00Z"),
    );
    // The same days in 2027: Friday 26 March and Sunday 31 October.
    expect(quietUntil([everyNight], new Date("2027-03-25T21:00:00Z"), ZONE)).toEqual(
      new Date("2027-03-26T04:00:00Z"),
    );
    expect(quietUntil([everyNight], new Date("2027-10-30T20:00:00Z"), ZONE)).toEqual(
      new Date("2027-10-31T05:00:00Z"),
    );
    // 06:30 on the morning summer time ended is still quiet; 07:00 isn't.
    expect(quietUntil([everyNight], new Date("2026-10-25T04:30:00Z"), ZONE)).toEqual(
      new Date("2026-10-25T05:00:00Z"),
    );
    expect(quietUntil([everyNight], new Date("2026-10-25T05:00:00Z"), ZONE)).toBeNull();
    // A period that ends in the skipped hour ends when the clocks reach it.
    const toHalfPastTwo: QuietPeriodRule = {
      startDay: null,
      startTime: "23:00",
      endDay: null,
      endTime: "02:30",
    };
    expect(quietUntil([toHalfPastTwo], new Date("2026-03-26T22:00:00Z"), ZONE)).toEqual(
      new Date("2026-03-27T00:30:00Z"),
    );
  });

  it("uses the house's zone, not the server's", () => {
    // 10:00 UTC is 05:00 in New York (quiet until 07:00 there, 12:00 UTC)
    // and 12:00 in Jerusalem (not quiet).
    expect(quietUntil([everyNight], new Date("2026-12-23T10:00:00Z"), "America/New_York")).toEqual(
      new Date("2026-12-23T12:00:00Z"),
    );
    expect(quietUntil([everyNight], new Date("2026-12-23T10:00:00Z"), ZONE)).toBeNull();
  });

  it("accepts times as the database gives them, with seconds", () => {
    const fromDatabase: QuietPeriodRule = {
      startDay: null,
      startTime: "22:00:00",
      endDay: null,
      endTime: "07:00:00",
    };
    expect(quietUntil([fromDatabase], at("2026-12-22", "23:30"), ZONE)).toEqual(
      at("2026-12-23", "07:00"),
    );
  });
});

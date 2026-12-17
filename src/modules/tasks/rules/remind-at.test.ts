import { describe, expect, it } from "vitest";

import { zonedMoment } from "@/lib/zoned-time";

import { remindAt } from "./remind-at";

const ZONE = "Asia/Jerusalem";
const at = (day: string, time: string) => zonedMoment(day, time, ZONE);

describe("remindAt", () => {
  it("008 AC-4.1 a task's reminder choices and its time", () => {
    const startsAt = at("2026-03-10", "16:30");
    expect(remindAt({ startsAt }, "none", ZONE)).toBeNull();
    expect(remindAt({ startsAt }, "at_time", ZONE)).toEqual(startsAt);
    expect(remindAt({ startsAt }, "hour_before", ZONE)).toEqual(at("2026-03-10", "15:30"));
    expect(remindAt({ startsAt }, "day_before", ZONE)).toEqual(at("2026-03-09", "16:30"));
    expect(remindAt({ startsAt }, "two_days_before", ZONE)).toEqual(at("2026-03-08", "16:30"));
    expect(remindAt({ startsAt }, "week_before", ZONE)).toEqual(at("2026-03-03", "16:30"));
    // A to-do with no due date has no reminder.
    expect(remindAt(null, "day_before", ZONE)).toBeNull();
  });

  it("008 AC-4.4 undated reminders are at 09:00 house time", () => {
    const of = { day: "2026-03-10" };
    expect(remindAt(of, "at_time", ZONE)).toEqual(at("2026-03-10", "09:00"));
    expect(remindAt(of, "day_before", ZONE)).toEqual(at("2026-03-09", "09:00"));
    expect(remindAt(of, "two_days_before", ZONE)).toEqual(at("2026-03-08", "09:00"));
    expect(remindAt(of, "week_before", ZONE)).toEqual(at("2026-03-03", "09:00"));
    expect(remindAt(of, "none", ZONE)).toBeNull();
    // "1 hour before" needs a time: on a date it's at the time.
    expect(remindAt(of, "hour_before", ZONE)).toEqual(at("2026-03-10", "09:00"));
    // Another house's zone: 09:00 there.
    expect(remindAt(of, "at_time", "Europe/London")).toEqual(new Date("2026-03-10T09:00:00Z"));
  });

  it("a day before across a summer-time change keeps the house's clock time", () => {
    // Israel moves to summer time early on Friday 27 March 2026: Friday
    // 18:00 reminds on Thursday at 18:00, 23 hours earlier.
    const startsAt = at("2026-03-27", "18:00");
    const reminder = remindAt({ startsAt }, "day_before", ZONE)!;
    expect(reminder).toEqual(at("2026-03-26", "18:00"));
    expect(startsAt.getTime() - reminder.getTime()).toBe(23 * 60 * 60 * 1000);
    // A week before an autumn date in winter time: still 09:00.
    expect(remindAt({ day: "2026-10-28" }, "week_before", ZONE)).toEqual(at("2026-10-21", "09:00"));
  });
});

import { describe, expect, it } from "vitest";

import { todayIn } from "@/lib/months";

import {
  daysToExpiry,
  groupOf,
  isInsideWindow,
  renewalState,
  snoozesThatFit,
  snoozeTime,
  windowStart,
  type RenewalDocument,
  type RenewalTask,
} from "./renewal-state";

const ZONE = "Asia/Jerusalem";

/** A document expiring on 31 March 2027, 30 days' lead: its window starts on 1 March. */
const insurance: RenewalDocument = { expiresOn: "2027-03-31", leadDays: 30, renewalFor: null };

describe("the list's groups (AC-3.1)", () => {
  it("010 AC-3.1 a document is renew soon from the window's first day, expired from the day after its expiry date, later before its window", () => {
    expect(groupOf("2027-02-28", insurance)).toBe("later"); // the day before the window
    expect(groupOf("2027-03-01", insurance)).toBe("renew_soon"); // its first day
    expect(groupOf("2027-03-31", insurance)).toBe("renew_soon"); // the expiry day itself
    expect(groupOf("2027-04-01", insurance)).toBe("expired"); // the day after
    expect(groupOf("2028-01-01", insurance)).toBe("expired");
  });

  it("days to expiry: in 12 days, today, expired 3 days ago", () => {
    expect(daysToExpiry("2027-03-19", "2027-03-31")).toBe(12);
    expect(daysToExpiry("2027-03-31", "2027-03-31")).toBe(0);
    expect(daysToExpiry("2027-04-03", "2027-03-31")).toBe(-3);
    // Across a clock change, still whole days.
    expect(daysToExpiry("2027-03-20", "2027-04-02")).toBe(13);
  });
});

describe("the renewal window (AC-4.1)", () => {
  it("010 AC-4.1 the window starts at expiry minus lead days in the house's calendar", () => {
    expect(windowStart("2027-03-31", 30)).toBe("2027-03-01");
    expect(windowStart("2027-03-31", 1)).toBe("2027-03-30");
    expect(windowStart("2028-03-01", 1)).toBe("2028-02-29"); // a leap year
    expect(windowStart("2027-11-30", 180)).toBe("2027-06-03");

    // Spring: the clocks go forward on Friday 26 March 2027. A window starting
    // that day starts at midnight house time, which is 22:00 UTC the day before.
    const spring = { expiresOn: "2027-04-25", leadDays: 30 };
    expect(windowStart(spring.expiresOn, spring.leadDays)).toBe("2027-03-26");
    expect(isInsideWindow(todayIn(ZONE, new Date("2027-03-25T21:59:00Z")), spring)).toBe(false);
    expect(isInsideWindow(todayIn(ZONE, new Date("2027-03-25T22:00:00Z")), spring)).toBe(true);

    // Autumn: the clocks go back on Sunday 31 October 2027. A window starting
    // that day starts at 21:00 UTC the day before (summer time still).
    const autumn = { expiresOn: "2027-11-30", leadDays: 30 };
    expect(windowStart(autumn.expiresOn, autumn.leadDays)).toBe("2027-10-31");
    expect(isInsideWindow(todayIn(ZONE, new Date("2027-10-30T20:59:00Z")), autumn)).toBe(false);
    expect(isInsideWindow(todayIn(ZONE, new Date("2027-10-30T21:00:00Z")), autumn)).toBe(true);
  });

  it("an expired document is inside its window", () => {
    expect(isInsideWindow("2027-05-01", insurance)).toBe(true);
  });
});

describe("where a renewal stands (research R2)", () => {
  const task = (status: RenewalTask["status"], deleted = false): RenewalTask => ({
    status,
    deleted,
  });
  const forThisDate: RenewalDocument = { ...insurance, renewalFor: "2027-03-31" };

  it("010 AC-3.2 each renewal state is worked out from the document and its task", () => {
    // Later: before the window, no open task.
    expect(renewalState("2027-02-28", insurance, null)).toBe("later");
    // Due, no task yet: inside the window (or expired) with none for this date.
    expect(renewalState("2027-03-01", insurance, null)).toBe("due");
    expect(renewalState("2027-04-05", insurance, null)).toBe("due");
    // Open: its task is open, waiting or accepted.
    for (const status of ["open", "waiting", "accepted"] as const) {
      expect(renewalState("2027-03-10", forThisDate, task(status)), status).toBe("open");
    }
    // Waiting for a new date: done, and still the same expiry date (AC-5.3).
    expect(renewalState("2027-03-20", forThisDate, task("done"))).toBe("waiting_for_date");
    // Cancelled: cancelled, or deleted (a deleted task counts as cancelled), or gone.
    expect(renewalState("2027-03-20", forThisDate, task("cancelled"))).toBe("cancelled");
    expect(renewalState("2027-03-20", forThisDate, task("open", true))).toBe("cancelled");
    expect(renewalState("2027-03-20", forThisDate, task("done", true))).toBe("cancelled");
    expect(renewalState("2027-03-20", forThisDate, null)).toBe("cancelled");
  });

  it("a new expiry date starts over: later until its window, then due", () => {
    // Renewed until 31 March 2028; the done task was for 2027.
    const renewed: RenewalDocument = { ...forThisDate, expiresOn: "2028-03-31" };
    expect(renewalState("2027-03-20", renewed, task("done"))).toBe("later");
    expect(renewalState("2028-03-01", renewed, task("done"))).toBe("due");
    // An open task still shows as open, whatever the dates (a "Not done after all").
    expect(renewalState("2027-03-20", renewed, task("accepted"))).toBe("open");
  });
});

describe("remind me later (research R6, AC-9.5)", () => {
  it("comes back at 09:00 house time, 1 or 7 days from today, across clock changes", () => {
    // Thursday 25 March 2027, 14:00 in Israel (winter time); tomorrow the clocks go forward.
    const tap = new Date("2027-03-25T12:00:00Z");
    expect(snoozeTime(tap, ZONE, 1)).toEqual(new Date("2027-03-26T06:00:00Z"));
    expect(snoozeTime(tap, ZONE, 7)).toEqual(new Date("2027-04-01T06:00:00Z"));
    // Late at night it's already the next day in the house.
    expect(snoozeTime(new Date("2027-03-24T22:30:00Z"), ZONE, 1)).toEqual(
      new Date("2027-03-26T06:00:00Z"),
    );
    // Autumn: summer time today, winter time tomorrow.
    expect(snoozeTime(new Date("2027-10-30T12:00:00Z"), ZONE, 1)).toEqual(
      new Date("2027-10-31T07:00:00Z"),
    );
  });

  it("010 AC-9.5 in a week isn't offered in the last 7 days, tomorrow not on the last day", () => {
    const at = (day: string) => new Date(`${day}T10:00:00Z`);
    const expiresOn = "2027-03-31";
    expect(snoozesThatFit(at("2027-03-23"), expiresOn, ZONE)).toEqual([1, 7]); // back on the 30th
    expect(snoozesThatFit(at("2027-03-24"), expiresOn, ZONE)).toEqual([1]); // a week is the 31st
    expect(snoozesThatFit(at("2027-03-29"), expiresOn, ZONE)).toEqual([1]); // tomorrow is the 30th
    expect(snoozesThatFit(at("2027-03-30"), expiresOn, ZONE)).toEqual([]); // tomorrow is the 31st
    expect(snoozesThatFit(at("2027-03-31"), expiresOn, ZONE)).toEqual([]);
    expect(snoozesThatFit(at("2027-04-02"), expiresOn, ZONE)).toEqual([]);
  });
});

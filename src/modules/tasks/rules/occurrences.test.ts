import { describe, expect, it } from "vitest";

import { repeatRuleSchema, type RepeatRule } from "../schemas";
import { localDayAndTime, zonedMoment } from "../times";
import { occurrenceDates, rotationAssignee } from "./occurrences";

// Spec 007, research R5, SC-004: each row is a rule as someone would set it
// up on the task form, a range of days, and exactly the dates it gives,
// numbered from the series' first date. 1 March 2027 is a Monday.
type Case = {
  name: string;
  rule: Record<string, unknown>;
  from: string;
  to: string;
  dates: string[];
  /** The first date's number in the range, when the range starts later than the series. */
  firstNumber?: number;
};

const CASES: Case[] = [
  {
    name: "every day",
    rule: { frequency: "daily", startsOn: "2027-03-01" },
    from: "2027-03-01",
    to: "2027-03-05",
    dates: ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05"],
  },
  {
    name: "every 3 days",
    rule: { frequency: "daily", interval: 3, startsOn: "2027-03-01" },
    from: "2027-03-01",
    to: "2027-03-12",
    dates: ["2027-03-01", "2027-03-04", "2027-03-07", "2027-03-10"],
  },
  {
    name: "every Sunday and Wednesday, starting on a Monday",
    rule: { frequency: "weekly", weekdays: [3, 0], startsOn: "2027-03-01" },
    from: "2027-03-01",
    to: "2027-03-14",
    dates: ["2027-03-03", "2027-03-07", "2027-03-10", "2027-03-14"],
  },
  {
    name: "every 2 weeks on Monday",
    rule: { frequency: "weekly", interval: 2, weekdays: [1], startsOn: "2027-03-01" },
    from: "2027-03-01",
    to: "2027-04-12",
    dates: ["2027-03-01", "2027-03-15", "2027-03-29", "2027-04-12"],
  },
  {
    name: "every month on the 31st: months without one are skipped",
    rule: { frequency: "monthly", monthDay: 31, startsOn: "2027-01-31" },
    from: "2027-01-01",
    to: "2027-07-31",
    dates: ["2027-01-31", "2027-03-31", "2027-05-31", "2027-07-31"],
  },
  {
    name: "every 2 months on the 31st: September and November have none",
    rule: { frequency: "monthly", interval: 2, monthDay: 31, startsOn: "2027-01-31" },
    from: "2027-01-01",
    to: "2027-12-31",
    dates: ["2027-01-31", "2027-03-31", "2027-05-31", "2027-07-31"],
  },
  {
    name: "every 3 months on the 15th",
    rule: { frequency: "monthly", interval: 3, monthDay: 15, startsOn: "2027-02-15" },
    from: "2027-01-01",
    to: "2027-12-31",
    dates: ["2027-02-15", "2027-05-15", "2027-08-15", "2027-11-15"],
  },
  {
    name: "the second Tuesday of every month",
    rule: { frequency: "monthly", monthWeek: 2, monthWeekday: 2, startsOn: "2027-01-01" },
    from: "2027-01-01",
    to: "2027-04-30",
    dates: ["2027-01-12", "2027-02-09", "2027-03-09", "2027-04-13"],
  },
  {
    name: "the fifth Tuesday: only months that have one",
    rule: { frequency: "monthly", monthWeek: 5, monthWeekday: 2, startsOn: "2027-01-01" },
    from: "2027-01-01",
    to: "2027-12-31",
    dates: ["2027-03-30", "2027-06-29", "2027-08-31", "2027-11-30"],
  },
  {
    name: "every year on 29 February: leap years only",
    rule: { frequency: "yearly", startsOn: "2028-02-29" },
    from: "2028-01-01",
    to: "2036-12-31",
    dates: ["2028-02-29", "2032-02-29", "2036-02-29"],
  },
  {
    name: "every year on 10 June",
    rule: { frequency: "yearly", startsOn: "2027-06-10" },
    from: "2027-01-01",
    to: "2029-12-31",
    dates: ["2027-06-10", "2028-06-10", "2029-06-10"],
  },
  {
    name: "Tuesday and Thursday, after 5 times",
    rule: { frequency: "weekly", weekdays: [2, 4], startsOn: "2027-03-02", endCount: 5 },
    from: "2027-03-01",
    to: "2027-12-31",
    dates: ["2027-03-02", "2027-03-04", "2027-03-09", "2027-03-11", "2027-03-16"],
  },
  {
    name: "every day until a date, that day included",
    rule: { frequency: "daily", startsOn: "2027-03-01", endsOn: "2027-03-03" },
    from: "2027-03-01",
    to: "2027-03-31",
    dates: ["2027-03-01", "2027-03-02", "2027-03-03"],
  },
  {
    name: "a range later than the first date keeps the numbers",
    rule: { frequency: "daily", startsOn: "2027-03-01" },
    from: "2027-03-10",
    to: "2027-03-11",
    dates: ["2027-03-10", "2027-03-11"],
    firstNumber: 9,
  },
  {
    name: "after 3 times counts the ones before the range",
    rule: { frequency: "weekly", weekdays: [1], startsOn: "2027-03-01", endCount: 3 },
    from: "2027-03-10",
    to: "2027-04-30",
    dates: ["2027-03-15"],
    firstNumber: 2,
  },
  {
    name: "every Friday across the night summer time starts (26 March 2027)",
    rule: { frequency: "weekly", weekdays: [5], startsOn: "2027-03-12" },
    from: "2027-03-01",
    to: "2027-04-09",
    dates: ["2027-03-12", "2027-03-19", "2027-03-26", "2027-04-02", "2027-04-09"],
  },
  {
    name: "every Sunday across the night summer time ends (31 October 2027)",
    rule: { frequency: "weekly", weekdays: [0], startsOn: "2027-10-17" },
    from: "2027-10-01",
    to: "2027-11-07",
    dates: ["2027-10-17", "2027-10-24", "2027-10-31", "2027-11-07"],
  },
  {
    name: "every day across the summer-time change",
    rule: { frequency: "daily", startsOn: "2027-03-25" },
    from: "2027-03-25",
    to: "2027-03-27",
    dates: ["2027-03-25", "2027-03-26", "2027-03-27"],
  },
];

function parseRule(rule: Record<string, unknown>): RepeatRule {
  return repeatRuleSchema.parse(rule);
}

describe("occurrenceDates", () => {
  it.each(CASES)(
    "007 AC-9.1 every kind of rule gives exactly its dates: $name",
    ({ rule, from, to, dates, firstNumber = 0 }) => {
      expect(occurrenceDates(parseRule(rule), from, to)).toEqual(
        dates.map((day, index) => ({ day, number: firstNumber + index })),
      );
    },
  );

  it("007 AC-9.1 an appointment keeps its time on the house's clocks when summer time changes", () => {
    const rule = parseRule({ frequency: "weekly", weekdays: [5], startsOn: "2027-03-19" });
    const days = occurrenceDates(rule, "2027-03-19", "2027-04-02").map(({ day }) => day);
    const shown = days.map((day) =>
      localDayAndTime(zonedMoment(day, "08:00", "Asia/Jerusalem"), "Asia/Jerusalem"),
    );
    expect(shown).toEqual(days.map((day) => ({ day, time: "08:00" })));
    // The moments themselves are an hour apart in UTC, before and after the change.
    expect(zonedMoment(days[0]!, "08:00", "Asia/Jerusalem").toISOString()).toBe(
      "2027-03-19T06:00:00.000Z",
    );
    expect(zonedMoment(days[2]!, "08:00", "Asia/Jerusalem").toISOString()).toBe(
      "2027-04-02T05:00:00.000Z",
    );
  });

  it("007 AC-9.1 a series ended the day before its first date has no dates", () => {
    // "From now on" on the first date ends the old series the day before (data-model.md).
    const rule: RepeatRule = {
      frequency: "daily",
      interval: 1,
      startsOn: "2027-03-01",
      endsOn: "2027-02-28",
    };
    expect(occurrenceDates(rule, "2027-01-01", "2027-12-31")).toEqual([]);
  });

  it("007 AC-9.1 with both an end date and a count, the earlier one ends it", () => {
    const base = { frequency: "daily", interval: 1, startsOn: "2027-03-01" } as const;
    const byCount: RepeatRule = { ...base, endsOn: "2027-03-10", endCount: 2 };
    const byDate: RepeatRule = { ...base, endsOn: "2027-03-02", endCount: 10 };
    expect(occurrenceDates(byCount, "2027-03-01", "2027-03-31").map(({ day }) => day)).toEqual([
      "2027-03-01",
      "2027-03-02",
    ]);
    expect(occurrenceDates(byDate, "2027-03-01", "2027-03-31").map(({ day }) => day)).toEqual([
      "2027-03-01",
      "2027-03-02",
    ]);
  });

  it("a range before the first date, or backwards, has no dates", () => {
    const rule = parseRule({ frequency: "daily", startsOn: "2027-03-01" });
    expect(occurrenceDates(rule, "2027-01-01", "2027-02-28")).toEqual([]);
    expect(occurrenceDates(rule, "2027-03-10", "2027-03-05")).toEqual([]);
  });

  it("refuses something that isn't a day", () => {
    const rule = parseRule({ frequency: "daily", startsOn: "2027-03-01" });
    expect(() => occurrenceDates(rule, "2027-02-30", "2027-03-05")).toThrow(RangeError);
  });
});

describe("rotationAssignee", () => {
  it("007 AC-9.4 rotation goes to each adult in turn", () => {
    const rotation = ["Dana", "Yoni", "Maya"];
    expect([0, 1, 2, 3, 4, 5, 6].map((n) => rotationAssignee(n, rotation))).toEqual([
      "Dana",
      "Yoni",
      "Maya",
      "Dana",
      "Yoni",
      "Maya",
      "Dana",
    ]);
  });

  it("007 AC-9.4 with someone out of the rotation, the turns go round those left", () => {
    expect([3, 4, 5].map((n) => rotationAssignee(n, ["Dana", "Maya"]))).toEqual([
      "Maya",
      "Dana",
      "Maya",
    ]);
  });

  it("007 AC-9.4 with no one left in the rotation, nobody's turn (Open)", () => {
    expect(rotationAssignee(4, [])).toBeNull();
  });

  it("refuses a number that isn't an occurrence's", () => {
    expect(() => rotationAssignee(-1, ["Dana"])).toThrow(RangeError);
    expect(() => rotationAssignee(1.5, ["Dana"])).toThrow(RangeError);
  });
});

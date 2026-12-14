import { describe, expect, it } from "vitest";

import {
  addDays,
  layoutMonth,
  layoutWeek,
  weekStartOf,
  weeksOfMonth,
  type CalendarItem,
} from "./calendar-layout";

const bar = (id: string, startDay: string, endDay: string): CalendarItem => ({
  id,
  kind: "bar",
  startDay,
  endDay,
});
const todo = (id: string, startDay: string): CalendarItem => ({ id, kind: "todo", startDay });
const timed = (id: string, startDay: string, startTime: string): CalendarItem => ({
  id,
  kind: "timed",
  startDay,
  startTime,
});

// December 2026: the 1st is a Tuesday; Sunday the 13th, Saturday the 19th.
const WEEK = "2026-12-13";

describe("calendar days", () => {
  it("007 AC-5.1 weeks and months start on Sunday", () => {
    expect(weekStartOf("2026-12-13")).toBe("2026-12-13");
    expect(weekStartOf("2026-12-16")).toBe("2026-12-13");
    expect(weekStartOf("2026-12-19")).toBe("2026-12-13");
    expect(weekStartOf("2027-01-01")).toBe("2026-12-27");
    expect(weeksOfMonth("2026-12")).toEqual([
      "2026-11-29",
      "2026-12-06",
      "2026-12-13",
      "2026-12-20",
      "2026-12-27",
    ]);
    // February 2026 starts on a Sunday and fits in four weeks.
    expect(weeksOfMonth("2026-02")).toEqual([
      "2026-02-01",
      "2026-02-08",
      "2026-02-15",
      "2026-02-22",
    ]);
    const days = layoutMonth([], "2026-12").weeks[0]!.days;
    expect(days.map((day) => day.day)).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
    expect(days.map((day) => day.inMonth)).toEqual([false, false, true, true, true, true, true]);
  });

  it("adds days across months, years and clock changes", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(addDays("2027-03-25", 7)).toBe("2027-04-01");
  });
});

describe("a week", () => {
  it("007 AC-5.4 a multi-day event is one bar across its days, broken at the week's edge", () => {
    const trip = bar("trip", "2026-12-17", "2026-12-22");
    const thisWeek = layoutWeek([trip], WEEK);
    expect(thisWeek.bars).toEqual([
      { item: trip, row: 0, startIndex: 4, span: 3, continuesBefore: false, continuesAfter: true },
    ]);
    expect(thisWeek.days.map((day) => day.bars.length)).toEqual([0, 0, 0, 0, 1, 1, 1]);
    const nextWeek = layoutWeek([trip], "2026-12-20");
    expect(nextWeek.bars).toEqual([
      { item: trip, row: 0, startIndex: 0, span: 3, continuesBefore: true, continuesAfter: false },
    ]);
  });

  it("007 AC-5.4 a bar keeps its row on each of its days, and bars that overlap stack", () => {
    const long = bar("long", "2026-12-13", "2026-12-16");
    const overlap = bar("overlap", "2026-12-15", "2026-12-17");
    const later = bar("later", "2026-12-18", "2026-12-18");
    const week = layoutWeek([later, overlap, long], WEEK);
    expect(week.bars.map((each) => [each.item.id, each.row])).toEqual([
      ["long", 0],
      ["later", 0],
      ["overlap", 1],
    ]);
    expect(week.rows).toBe(2);
    // Tuesday and Wednesday have both bars, each on its own row.
    expect(week.days[2]!.bars.map((each) => each.row)).toEqual([0, 1]);
    expect(week.days[3]!.bars.map((each) => each.row)).toEqual([0, 1]);
  });

  it("007 AC-5.3 lists a day's to-dos apart from its timed items, which are in time order", () => {
    const week = layoutWeek(
      [
        timed("late", "2026-12-16", "18:00"),
        todo("sink", "2026-12-16"),
        timed("early", "2026-12-16", "08:30"),
        todo("other day", "2026-12-17"),
        todo("last week", "2026-12-12"),
      ],
      WEEK,
    );
    const wednesday = week.days[3]!;
    expect(wednesday.todos.map((item) => item.id)).toEqual(["sink"]);
    expect(wednesday.timed.map((item) => item.id)).toEqual(["early", "late"]);
    expect(week.days.flatMap((day) => day.todos).map((item) => item.id)).not.toContain("last week");
  });
});

describe("a month", () => {
  it("007 AC-5.6 a day with more items than fit shows how many more", () => {
    const month = layoutMonth(
      [
        todo("a", "2026-12-16"),
        todo("b", "2026-12-16"),
        timed("c", "2026-12-16", "09:00"),
        timed("d", "2026-12-16", "10:00"),
        todo("alone", "2026-12-17"),
      ],
      "2026-12",
    );
    const week = month.weeks[2]!;
    const wednesday = week.days[3]!;
    expect(wednesday.shown.map((item) => item.id)).toEqual(["a", "b"]);
    expect(wednesday.more).toBe(2);
    expect(wednesday.all.map((item) => item.id)).toEqual(["a", "b", "c", "d"]);
    expect(week.days[4]!.more).toBe(0);
  });

  it("007 AC-5.6 bars take the first rows; those that don't fit count as more", () => {
    const month = layoutMonth(
      [
        bar("one", "2026-12-14", "2026-12-15"),
        bar("b-second", "2026-12-14", "2026-12-14"),
        bar("c-third", "2026-12-14", "2026-12-14"),
        todo("sink", "2026-12-14"),
        todo("tuesday", "2026-12-15"),
      ],
      "2026-12",
    );
    const week = month.weeks[2]!;
    expect(week.rows).toBe(2);
    expect(week.bars.map((each) => each.item.id)).toEqual(["one", "b-second"]);
    const monday = week.days[1]!;
    expect(monday.shown).toEqual([]);
    expect(monday.more).toBe(2);
    expect(monday.all.map((item) => item.id)).toEqual(["one", "b-second", "c-third", "sink"]);
    // Tuesday has only the first bar: one row kept, room for its to-do.
    expect(week.days[2]!.barRows).toBe(1);
    expect(week.days[2]!.shown.map((item) => item.id)).toEqual(["tuesday"]);
    expect(week.days[2]!.more).toBe(0);
  });

  it("007 AC-5.6 a day without bars uses both places, even in a week with bars", () => {
    const month = layoutMonth(
      [
        bar("long", "2026-12-13", "2026-12-16"),
        bar("overlap", "2026-12-15", "2026-12-16"),
        timed("dentist", "2026-12-18", "16:00"),
        todo("one", "2026-12-17"),
        todo("two", "2026-12-17"),
      ],
      "2026-12",
    );
    const week = month.weeks[2]!;
    expect(week.rows).toBe(2);
    expect(week.days[5]!.barRows).toBe(0);
    expect(week.days[5]!.shown.map((item) => item.id)).toEqual(["dentist"]);
    expect(week.days[4]!.shown.map((item) => item.id)).toEqual(["one", "two"]);
    expect(week.days[4]!.more).toBe(0);
  });

  it("a bar that ends before it starts is left out", () => {
    expect(layoutWeek([bar("wrong", "2026-12-16", "2026-12-14")], WEEK).bars).toEqual([]);
  });

  it("a quiet week leaves both places for the day's items", () => {
    const month = layoutMonth([todo("a", "2026-12-02"), todo("b", "2026-12-02")], "2026-12");
    expect(month.weeks[0]!.days[3]!.shown.map((item) => item.id)).toEqual(["a", "b"]);
    expect(month.weeks[0]!.days[3]!.more).toBe(0);
  });
});

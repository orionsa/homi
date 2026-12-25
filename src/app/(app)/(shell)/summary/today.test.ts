import { describe, expect, it } from "vitest";

import { zonedMoment } from "@/lib/zoned-time";

import { dayBars, todaySummary, type TodayThing } from "./today";

const ZONE = "Asia/Jerusalem";
const DAY = "2026-12-21";
const at = (time: string, day = DAY) => zonedMoment(day, time, ZONE).getTime();

/** A thing on Today, `from`–`to` on the house's clocks; without times, a to-do. */
function thing(title: string, from?: string, to?: string, more: Partial<TodayThing> = {}) {
  return {
    href: `/tasks/${title}`,
    title,
    startsAt: from ? at(from) : null,
    endsAt: to ? at(to) : null,
    color: null,
    people: [],
    guests: [],
    names: [],
    ...more,
  } satisfies TodayThing;
}

const summaryAt = (things: TodayThing[], time: string) => todaySummary(things, at(time), ZONE);
/** Which bars are filled, as the time each starts at. */
function filled(things: TodayThing[], day = DAY) {
  const { slots, startLabel } = dayBars(things, at("12:00", day), ZONE);
  const from = Number(startLabel.slice(0, 2)) * 60;
  return slots.flatMap((slot, index) => {
    const minutes = from + index * 30;
    const time = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${minutes % 60 ? "30" : "00"}`;
    return slot === null ? [] : [time];
  });
}

describe("todaySummary (contracts/summary-cards.md, Today)", () => {
  const day = [
    thing("dentist", "08:30", "09:15"),
    thing("parents", "16:30", "17:30"),
    thing("trip"),
    thing("rates"),
  ];

  it("012 AC-3.3 within 60 minutes it shows the minutes, later the start time, and after the last one how many other things", () => {
    expect(summaryAt(day, "07:50")).toMatchObject({
      kind: "next",
      thing: { title: "dentist" },
      minutes: 40,
      time: "08:30",
      more: 0,
    });
    // An hour before is still minutes; a minute earlier is the time.
    expect(summaryAt(day, "07:30")).toMatchObject({ minutes: 60 });
    expect(summaryAt(day, "07:29")).toMatchObject({ minutes: null, time: "08:30" });
    expect(summaryAt(day, "08:29")).toMatchObject({ minutes: 1 });
    // Part of a minute counts as a whole one.
    expect(todaySummary(day, at("07:50") + 1_000, ZONE)).toMatchObject({ minutes: 40 });
    expect(todaySummary(day, at("07:50") + 59_000, ZONE)).toMatchObject({ minutes: 40 });
    // The moment it starts, the card moves on, though it's still going on.
    expect(summaryAt(day, "08:30")).toMatchObject({ thing: { title: "parents" }, time: "16:30" });
    // Nothing left: the things without a time, not the ones that are over.
    expect(summaryAt(day, "16:30")).toMatchObject({ kind: "rest", count: 2 });
  });

  it("012 AC-3.3 two at the same time: the first in Today's order, and one more", () => {
    const things = [
      thing("vet", "10:00"),
      thing("dentist", "10:00", "10:30"),
      thing("later", "11:00"),
    ];
    expect(summaryAt(things, "09:30")).toMatchObject({ thing: { title: "vet" }, more: 1 });
    expect(summaryAt(things, "10:00")).toMatchObject({ thing: { title: "later" }, more: 0 });
  });

  it("012 AC-3.6 with nothing today there's no card", () => {
    expect(summaryAt([], "09:00")).toBeNull();
    // Nor when everything today is over and nothing else is listed.
    expect(summaryAt([thing("dentist", "08:30", "09:15")], "20:00")).toBeNull();
  });
});

describe("dayBars", () => {
  it("012 AC-3.4 the bars run from 07:00 to 22:00, longer when something is outside, with the current half hour marked", () => {
    const bars = dayBars([thing("dentist", "08:30", "09:15", { color: 6 })], at("08:59"), ZONE);
    expect(bars).toMatchObject({ startLabel: "07:00", endLabel: "22:00", nowIndex: 3 });
    expect(bars.slots).toHaveLength(30);
    // 08:30–09:15 is on in two half hours, in its assignee's colour.
    expect(bars.slots.flatMap((slot, index) => (slot === null ? [] : [[index, slot]]))).toEqual([
      [3, 6],
      [4, 6],
    ]);
    // Longer, to the whole hour.
    const long = dayBars(
      [thing("run", "05:45", "06:15"), thing("film", "21:30", "23:10")],
      at("06:00"),
      ZONE,
    );
    expect(long).toMatchObject({ startLabel: "05:00", endLabel: "24:00", nowIndex: 2 });
    // Now outside the bars: nothing is marked.
    expect(dayBars([], at("06:59"), ZONE).nowIndex).toBeNull();
    expect(dayBars([], at("22:00"), ZONE).nowIndex).toBeNull();
    expect(dayBars([], at("21:59"), ZONE).nowIndex).toBe(29);
  });

  it("012 AC-3.4 something without an end fills one bar, and an event or an appointment nobody has is neutral", () => {
    const { slots } = dayBars([thing("call", "10:10")], at("08:00"), ZONE);
    expect(slots.filter((slot) => slot !== null)).toEqual(["neutral"]);
    expect(filled([thing("call", "10:10")])).toEqual(["10:00"]);
    expect(filled([thing("call", "21:45")])).toEqual(["21:30"]);
    // Ending exactly on the half hour doesn't reach into the next one.
    expect(filled([thing("class", "10:00", "11:00")])).toEqual(["10:00", "10:30"]);
    // Into the next day: up to midnight.
    const party = thing("party", "23:00", undefined, { endsAt: at("01:00", "2026-12-22") });
    expect(filled([party])).toEqual(["23:00", "23:30"]);
  });

  it("012 AC-3.4 two things at once show the first in Today's order", () => {
    const { slots } = dayBars(
      [thing("vet", "10:00", "11:00", { color: 2 }), thing("call", "10:30", "11:30", { color: 9 })],
      at("08:00"),
      ZONE,
    );
    expect(slots.slice(6, 9)).toEqual([2, 2, 9]);
  });

  it("012 AC-3.4 on the days the clocks change, the bars go by what the clocks show", () => {
    // Summer time starts: 02:00 becomes 03:00. An hour really passes, two on the clock.
    const spring = "2027-03-26";
    const night = thing("night", undefined, undefined, {
      startsAt: at("01:30", spring),
      endsAt: at("03:30", spring),
    });
    expect(filled([night], spring)).toEqual(["01:30", "02:00", "02:30", "03:00"]);
    expect(dayBars([], at("08:00", spring), ZONE).nowIndex).toBe(2);
    // Winter time starts: 01:00–02:00 happens twice.
    const autumn = "2027-10-31";
    const early = thing("early", undefined, undefined, {
      startsAt: at("01:30", autumn),
      endsAt: at("01:30", autumn) + 45 * 60_000,
    });
    expect(filled([early], autumn)).toEqual(["01:30"]);
    expect(dayBars([], at("08:00", autumn), ZONE)).toMatchObject({ nowIndex: 2 });
    expect(dayBars([], at("08:00", autumn), ZONE).slots).toHaveLength(30);
  });
});

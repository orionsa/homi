import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import { zonedMoment } from "@/lib/zoned-time";

import en from "../../../../../messages/en.json";
import he from "../../../../../messages/he.json";
import { weekSummary } from "./tasks";

const ZONE = "Asia/Jerusalem";
// Monday 21/12/2026; its week is Sunday 20/12 to Saturday 26/12.
const MONDAY = zonedMoment("2026-12-21", "09:00", ZONE);

let made = 0;
const todo = (dueOn: string | null) => ({ id: `todo-${(made += 1)}`, dueOn, startsAt: null });
const appointment = (day: string, time: string) => ({
  id: `appointment-${(made += 1)}`,
  dueOn: null,
  startsAt: zonedMoment(day, time, ZONE),
});
const counts = (summary: ReturnType<typeof weekSummary>) => summary?.days.map((day) => day.count);

describe("weekSummary (contracts/summary-cards.md, Tasks)", () => {
  it("012 AC-3.2 it counts the listed tasks due Sunday to Saturday", () => {
    const summary = weekSummary(
      [
        todo("2026-12-19"), // Saturday before: overdue, but not this week's.
        todo("2026-12-20"),
        todo("2026-12-21"),
        appointment("2026-12-21", "16:30"),
        appointment("2026-12-26", "23:30"),
        todo("2026-12-27"), // The next Sunday.
        appointment("2026-12-27", "00:15"),
        todo(null),
      ],
      MONDAY,
      ZONE,
    );
    expect(summary).toMatchObject({ count: 4, today: 2 });
    expect(counts(summary)).toEqual([1, 2, 0, 0, 0, 0, 1]);
    expect(summary!.days.map((day) => day.current)).toEqual([
      false,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it("012 AC-3.2 a task on both lists counts once, and a busy day's number is exact", () => {
    const twice = todo("2026-12-22");
    const busy = Array.from({ length: 6 }, () => todo("2026-12-23"));
    const summary = weekSummary([twice, ...busy, { ...twice }], MONDAY, ZONE);
    // The card draws at most four blocks (SummaryBars), but the number has all six.
    expect(summary).toMatchObject({ count: 7, today: 0 });
    expect(counts(summary)).toEqual([0, 0, 1, 6, 0, 0, 0]);
  });

  it("012 AC-3.2 on Saturday night the week is the house's, not the server's", () => {
    const tasks = [todo("2026-12-26"), todo("2026-12-27")];
    // 23:59 on Saturday in Israel, and a minute later: Sunday, a new week.
    const saturday = weekSummary(tasks, zonedMoment("2026-12-26", "23:59", ZONE), ZONE);
    expect(counts(saturday)).toEqual([0, 0, 0, 0, 0, 0, 1]);
    const sunday = weekSummary(tasks, zonedMoment("2026-12-27", "00:00", ZONE), ZONE);
    expect(counts(sunday)).toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(sunday).toMatchObject({ count: 1, today: 1 });
  });

  it("012 AC-3.6 with nothing due this week there's no card", () => {
    expect(weekSummary([], MONDAY, ZONE)).toBeNull();
    expect(
      weekSummary([todo(null), todo("2026-12-01"), todo("2027-01-01")], MONDAY, ZONE),
    ).toBeNull();
  });
});

describe("the card's sentence, all a screen reader hears", () => {
  const say = (locale: "en" | "he", count: number, today: number) =>
    createTranslator({ locale, messages: { en, he }[locale], namespace: "summary.tasks" })(
      "sentence",
      { count, today },
    );

  it("012 AC-3.7 one task, and several, in both languages", () => {
    expect(say("en", 1, 0)).toBe("1 task due this week, not today.");
    expect(say("en", 1, 1)).toBe("1 task due this week, today.");
    expect(say("en", 3, 0)).toBe("3 tasks due this week, none of them today.");
    expect(say("en", 3, 2)).toBe("3 tasks due this week, 2 of them today.");
    expect(say("he", 1, 0)).toBe("משימה אחת לביצוע השבוע, לא היום.");
    expect(say("he", 1, 1)).toBe("משימה אחת לביצוע השבוע, היום.");
    expect(say("he", 3, 0)).toBe("3 משימות לביצוע השבוע, ואף אחת מהן לא היום.");
    expect(say("he", 3, 1)).toBe("3 משימות לביצוע השבוע, אחת מהן היום.");
  });
});

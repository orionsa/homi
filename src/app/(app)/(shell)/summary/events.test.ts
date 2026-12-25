import { describe, expect, it } from "vitest";

import { nextEvent } from "./events";

const ZONE = "Asia/Jerusalem";
// 14:00 on 25/12/2026 in Israel.
const NOW = new Date("2026-12-25T12:00:00Z");
const slot = (title: string, startsAt: string) => ({
  title,
  startsAt: new Date(startsAt),
  startOn: null,
});
const day = (title: string, startOn: string) => ({ title, startsAt: null, startOn });
const next = (events: Parameters<typeof nextEvent>[0], now = NOW) =>
  (nextEvent(events, now, ZONE) as { title: string } | null)?.title;

describe("nextEvent (contracts/summary-cards.md, Events)", () => {
  it("012 AC-3.2 the next event is the first that hasn't started", () => {
    const underWay = slot("under way", "2026-12-25T11:00:00Z");
    const evening = slot("evening", "2026-12-25T17:30:00Z");
    const allDayToday = day("all day today", "2026-12-25");
    const range = day("a range that began yesterday", "2026-12-24");
    const tomorrow = day("tomorrow", "2026-12-26");
    expect(next([range, allDayToday, underWay, evening, tomorrow])).toBe("evening");
    expect(next([range, allDayToday, underWay, tomorrow])).toBe("tomorrow");
  });

  it("012 AC-3.2 a timed event has started at its very start time", () => {
    const now = slot("now", "2026-12-25T12:00:00Z");
    expect(next([now])).toBeUndefined();
    expect(next([now], new Date(NOW.getTime() - 1))).toBe("now");
  });

  it("012 AC-3.2 a day starts at midnight in the house's time zone", () => {
    const tomorrow = day("tomorrow", "2026-12-26");
    // 23:59 and 00:00 in Israel.
    expect(next([tomorrow], new Date("2026-12-25T21:59:00Z"))).toBe("tomorrow");
    expect(next([tomorrow], new Date("2026-12-25T22:00:00Z"))).toBeUndefined();
  });

  it("012 AC-3.6 without an upcoming event there's no card", () => {
    expect(nextEvent([], NOW, ZONE)).toBeNull();
    expect(nextEvent([day("today", "2026-12-25")], NOW, ZONE)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import { calendarDiff, type SentEntry, type WantedEntry } from "./calendar-diff";

const wanted = (id: string, hash = "new", source: "task" | "event" = "task"): WantedEntry => ({
  hash,
  thing: {
    source,
    id,
    title: id,
    location: null,
    savedAt: new Date(0),
    time: { firstDay: "2027-01-01", lastDay: "2027-01-01" },
  },
});
const sent = (
  sourceId: string,
  sentHash: string | null = "new",
  source: "task" | "event" = "task",
): SentEntry => ({
  rowId: `row-${sourceId}`,
  source,
  sourceId,
  entryId: `entry-${sourceId}`,
  sentHash,
});

describe("the difference to send", () => {
  it("nothing changed gives no work", () => {
    const nothing = { add: [], update: [], remove: [] };
    expect(calendarDiff([], [])).toEqual(nothing);
    expect(calendarDiff([wanted("a"), wanted("b")], [sent("b"), sent("a")])).toEqual(nothing);
  });

  it("adds what's new, updates what changed and removes what no longer belongs", () => {
    const diff = calendarDiff(
      [wanted("new"), wanted("changed"), wanted("same")],
      [sent("changed", "old"), sent("same"), sent("gone")],
    );
    expect(diff).toEqual({
      add: [{ wanted: wanted("new"), sent: null }],
      update: [{ wanted: wanted("changed"), sent: sent("changed", "old") }],
      remove: [sent("gone")],
    });
  });

  it("an entry whose answer never came is sent again with the same id", () => {
    const unknown = sent("a", null);
    expect(calendarDiff([wanted("a")], [unknown])).toEqual({
      add: [{ wanted: wanted("a"), sent: unknown }],
      update: [],
      remove: [],
    });
    // No longer wanted: it may be there, so it's removed.
    expect(calendarDiff([], [unknown]).remove).toEqual([unknown]);
  });

  it("the same thing twice never gives two entries", () => {
    expect(calendarDiff([wanted("a"), wanted("a")], []).add).toHaveLength(1);
    expect(calendarDiff([wanted("a"), wanted("a")], [sent("a")]).add).toEqual([]);
  });

  it("a task and an event with the same id are two things", () => {
    const diff = calendarDiff([wanted("a", "new", "event")], [sent("a")]);
    expect(diff.add).toHaveLength(1);
    expect(diff.remove).toEqual([sent("a")]);
  });
});

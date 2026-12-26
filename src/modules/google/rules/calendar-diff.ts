import type { PersonalCalendarThing } from "@/modules/tasks";

/**
 * What to send to an adult's "Homi" calendar (spec 013, research R3): the
 * difference between what should be there and what was sent. Pure.
 */

/** Something that should be in the calendar, and the hash of its entry. */
export type WantedEntry = { thing: PersonalCalendarThing; hash: string };

/** A live row of `google.calendar_entries`. */
export type SentEntry = {
  rowId: string;
  source: PersonalCalendarThing["source"];
  sourceId: string;
  /** The entry's id at Google. */
  entryId: string;
  /** What Google confirmed; null while its answer isn't known. */
  sentHash: string | null;
};

export type CalendarDiff = {
  /**
   * To insert. With `sent`, it was tried before and the answer never came: try
   * again with the same id, so there can't be a second entry (research R5).
   */
  add: { wanted: WantedEntry; sent: SentEntry | null }[];
  update: { wanted: WantedEntry; sent: SentEntry }[];
  remove: SentEntry[];
};

const keyOf = (source: PersonalCalendarThing["source"], id: string) => `${source}:${id}`;

export function calendarDiff(
  wanted: readonly WantedEntry[],
  sent: readonly SentEntry[],
): CalendarDiff {
  // By what each is about, so the same thing twice is one entry.
  const wantedByKey = new Map(
    wanted.map((each) => [keyOf(each.thing.source, each.thing.id), each]),
  );
  const sentByKey = new Map(sent.map((each) => [keyOf(each.source, each.sourceId), each]));

  const diff: CalendarDiff = { add: [], update: [], remove: [] };
  for (const [key, each] of wantedByKey) {
    const before = sentByKey.get(key) ?? null;
    if (!before || before.sentHash === null) diff.add.push({ wanted: each, sent: before });
    else if (before.sentHash !== each.hash) diff.update.push({ wanted: each, sent: before });
  }
  for (const [key, each] of sentByKey) {
    if (!wantedByKey.has(key)) diff.remove.push(each);
  }
  return diff;
}

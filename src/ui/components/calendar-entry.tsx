import Link from "next/link";

import { Repeat } from "../icons";
import { cn } from "../lib/utils";
import { memberColorBackground, type MemberColor } from "../member-colors";
import { UserText } from "./UserText";

/** One thing on the calendar, ready to draw: a task or an event (spec 007). */
export type CalendarEntry = {
  id: string;
  /** As typed. */
  title: string;
  /** The task's or event's page (AC-5.5). */
  href: string;
  /** The assignee's colour; without one it's neutral (AC-5.2). */
  color?: MemberColor;
  /** Shown beside a neutral entry, already translated: "Open". */
  openLabel?: string;
  /** Done tasks are faded (AC-5.2). */
  faded?: boolean;
  /** For timed things, already formatted: "16:00–16:30". */
  time?: string;
  /**
   * A later date of a repeating task, not made yet (spec 007, AC-9.2): drawn
   * faded with a dashed edge and the repeat mark, whose name this is,
   * already translated: "Repeats".
   */
  repeatingLabel?: string;
};

/** A bar's piece in one week (from the calendar layout rule, spec 007 R7). */
export type CalendarBar = {
  item: CalendarEntry;
  row: number;
  startIndex: number;
  span: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
};

/** The entry's colours: the assignee's, neutral, or faded with a dot of their colour. */
export function entryColours(entry: CalendarEntry): string {
  if (entry.repeatingLabel)
    return "border border-dashed border-border bg-card text-muted-foreground";
  if (entry.faded) return "border border-border bg-card text-muted-foreground";
  if (entry.color) return cn(memberColorBackground[entry.color], "text-member-foreground");
  return "bg-muted text-foreground";
}

/**
 * The entry's text: its time, title (struck through when faded) and "Open".
 * `compact` (a month's cell): the title is cut with "…" rather than going
 * under the time.
 */
export function EntryText({ entry, compact = false }: { entry: CalendarEntry; compact?: boolean }) {
  return (
    <>
      {entry.repeatingLabel ? (
        <Repeat
          role="img"
          aria-label={entry.repeatingLabel}
          focusable="false"
          className="size-3.5 shrink-0"
        />
      ) : null}
      {(entry.faded || entry.repeatingLabel) && entry.color ? (
        <span
          aria-hidden="true"
          className={cn("size-2.5 shrink-0 rounded-full", memberColorBackground[entry.color])}
        />
      ) : null}
      {entry.time ? <span className="shrink-0 tabular-nums">{entry.time}</span> : null}
      {/* At least 5 rem wide: in a narrow column the title goes under the time rather than vanish. */}
      <span className={cn("flex-1 truncate", compact ? "min-w-0" : "min-w-20")}>
        <UserText truncate>
          {/* Inside the cut-off box: a line through doesn't reach into an inline block. */}
          {entry.faded ? <span className="line-through">{entry.title}</span> : entry.title}
        </UserText>
      </span>
      {!entry.color && entry.openLabel ? (
        <span className="shrink-0 font-medium">{entry.openLabel}</span>
      ) : null}
    </>
  );
}

/** One entry as a link, at least 44 px tall. */
export function EntryLink({ entry, className }: { entry: CalendarEntry; className?: string }) {
  return (
    <Link
      href={entry.href}
      className={cn(
        "flex min-h-11 flex-wrap items-center gap-x-1.5 rounded-md px-2 py-1 look:rounded-lg text-caption focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        entryColours(entry),
        className,
      )}
    >
      <EntryText entry={entry} />
    </Link>
  );
}

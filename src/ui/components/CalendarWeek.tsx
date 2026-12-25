import Link from "next/link";

import { cn } from "../lib/utils";
import {
  entryColours,
  EntryLink,
  EntryText,
  type CalendarBar,
  type CalendarEntry,
} from "./calendar-entry";

export type CalendarWeekDay = {
  /** "2026-12-16". */
  day: string;
  /** Already formatted: "Wednesday 16/12". */
  label: string;
  /** The bars covering this day (from the layout rule). */
  bars: readonly CalendarBar[];
  todos: readonly CalendarEntry[];
  /** In time order. */
  timed: readonly CalendarEntry[];
};

export type CalendarWeekProps = {
  /** The week's name for screen readers: "Week of 13 December". */
  label: string;
  /** The seven days, Sunday first (AC-5.1). */
  days: readonly CalendarWeekDay[];
  /** How many bar rows the week has (from the layout rule). */
  rows: number;
  /** Today, "2026-12-16", marked when it's in the week. */
  today?: string;
  /** Already translated: "Today". */
  todayLabel: string;
  /** Already translated, for a day with nothing: "Nothing planned". */
  emptyLabel: string;
};

/**
 * A week of the calendar (spec 007, AC-5.1–5.5; research R7). On a phone the
 * seven days are a list; from 1024 px they're seven columns side by side.
 * Each day shows its bars (all-day and multi-day events), its to-dos, then
 * what's at a time, in order. A bar keeps its row on each of its days, so in
 * columns its pieces line up into one bar, rounded only at its real ends.
 * Every entry is a link to its page. The grid follows the page's direction:
 * Sunday is at the start, on the right in Hebrew. In the new look each day is
 * a card on a phone, and the week is one card on a computer (spec 012).
 */
export function CalendarWeek({
  label,
  days,
  rows,
  today,
  todayLabel,
  emptyLabel,
}: CalendarWeekProps) {
  return (
    <ol
      aria-label={label}
      className="flex flex-col gap-4 lg:grid lg:grid-cols-7 lg:gap-0 look:gap-3 look:lg:gap-0 look:lg:overflow-hidden look:lg:rounded-xl look:lg:bg-card"
    >
      {days.map((day, index) => {
        const isToday = day.day === today;
        const empty = day.bars.length + day.todos.length + day.timed.length === 0;
        return (
          <li
            key={day.day}
            aria-current={isToday ? "date" : undefined}
            className="flex min-w-0 flex-col gap-1 lg:border-e lg:border-border lg:pb-2 lg:first:border-s look:rounded-xl look:bg-card look:p-4 look:lg:rounded-none look:lg:bg-transparent look:lg:p-0 look:lg:pb-2 look:lg:first:border-s-0 look:lg:last:border-e-0"
          >
            <p
              className={cn(
                "flex items-center gap-2 text-body font-bold lg:h-16 lg:justify-center lg:overflow-hidden lg:border-b lg:border-border lg:px-1 lg:text-center lg:text-caption",
                isToday && "text-accent",
              )}
            >
              <span>{day.label}</span>
              {isToday ? (
                // In columns every header is the same height, so bars line up: today keeps its colour, and "Today" is read out.
                <span className="rounded-full bg-accent px-2 text-caption text-accent-foreground lg:sr-only">
                  {todayLabel}
                </span>
              ) : null}
            </p>
            {/* Bars on their rows. In columns an empty row keeps its place, so bars line up. */}
            {Array.from({ length: rows }, (_, row) => {
              const bar = day.bars.find((each) => each.row === row);
              if (!bar)
                return <div key={row} aria-hidden="true" className="hidden min-h-11 lg:block" />;
              const first = index === bar.startIndex;
              const last = index === bar.startIndex + bar.span - 1;
              return (
                <Link
                  key={row}
                  href={bar.item.href}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-md px-2 text-caption focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring lg:rounded-none look:rounded-lg look:lg:rounded-none",
                    entryColours(bar.item),
                    first && !bar.continuesBefore && "lg:rounded-s-md look:lg:rounded-s-lg",
                    last && !bar.continuesAfter && "lg:rounded-e-md look:lg:rounded-e-lg",
                    !first && "lg:border-s-0",
                    !last && "lg:border-e-0",
                  )}
                >
                  {/* In columns the title is shown once, on the bar's first day in the week. */}
                  <span
                    className={cn(
                      "flex min-w-0 flex-1 items-center gap-1.5",
                      !first && "lg:sr-only",
                    )}
                  >
                    <EntryText entry={bar.item} />
                  </span>
                </Link>
              );
            })}
            <div className="flex flex-col gap-1 lg:px-1">
              {[...day.todos, ...day.timed].map((entry, position) => (
                <EntryLink key={`${position}-${entry.id}`} entry={entry} />
              ))}
              {empty ? (
                <p className="text-caption text-muted-foreground lg:hidden">{emptyLabel}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

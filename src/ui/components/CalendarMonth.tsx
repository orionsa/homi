"use client";

import { useState } from "react";

import { cn } from "../lib/utils";
import { BottomSheet } from "./BottomSheet";
import {
  entryColours,
  EntryLink,
  EntryText,
  type CalendarBar,
  type CalendarEntry,
} from "./calendar-entry";

export type CalendarMonthDay = {
  /** "2026-12-16". */
  day: string;
  /** Already formatted, the day's name in full: "Wednesday 16 December". */
  label: string;
  /** Whether it's in the month shown (the first and last weeks reach into others). */
  inMonth: boolean;
  /** The bars covering this day (from the layout rule). */
  bars: readonly CalendarBar[];
  /** The bar rows this day keeps, down to its lowest bar (from the layout rule). */
  barRows: number;
  /** What fits after the day's bar rows. */
  shown: readonly CalendarEntry[];
  /** Already translated, when some don't fit: "+2 more" (AC-5.6). */
  moreLabel?: string;
  /** Everything on the day, for its list. */
  all: readonly CalendarEntry[];
  /** Already translated, read after the day's name: "3 things". Without it, nothing is planned. */
  summary?: string;
};

export type CalendarMonthWeek = {
  /** Its Sunday. */
  start: string;
  /** The bar rows drawn in this week, at most two (from the layout rule). */
  rows: number;
  days: readonly CalendarMonthDay[];
};

export type CalendarMonthProps = {
  /** The month's name for screen readers: "December 2026". */
  label: string;
  /** The weekdays' short names, Sunday first: "Sun" … (AC-5.1). */
  weekdays: readonly string[];
  weeks: readonly CalendarMonthWeek[];
  /** Today, "2026-12-16", marked when it's shown. */
  today?: string;
  /** Already translated: "Today". */
  todayLabel: string;
  /** The day list's close button, already translated: "Close". */
  closeLabel: string;
  /** Already translated, for a day with nothing: "Nothing planned". */
  emptyLabel: string;
};

/**
 * A month of the calendar (spec 007, AC-5.1, AC-5.4, AC-5.6; research R7):
 * weeks from Sunday, each day with its number, bars across days (broken at
 * the week's edge), up to two things and "+N more". A day is one button: it
 * opens the day's full list in a sheet, where each thing is a link to its
 * page. The cells are too small for a 44 px target per thing. In the new look
 * the month is one card with no lines (spec 012).
 */
export function CalendarMonth({
  label,
  weekdays,
  weeks,
  today,
  todayLabel,
  closeLabel,
  emptyLabel,
}: CalendarMonthProps) {
  // The open day by its date, so its list follows new data while it's open.
  const [openDay, setOpenDay] = useState<string | null>(null);
  const open = weeks.flatMap((week) => week.days).find((day) => day.day === openDay) ?? null;
  return (
    <section
      aria-label={label}
      className="flex flex-col look:rounded-xl look:bg-card look:px-1 look:py-2"
    >
      <div aria-hidden="true" className="grid grid-cols-7 border-b border-border look:border-b-0">
        {weekdays.map((weekday) => (
          <span
            key={weekday}
            className="truncate py-1 text-center text-caption text-muted-foreground"
          >
            {weekday}
          </span>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week.start} className="grid grid-cols-7 border-b border-border look:border-b-0">
          {week.days.map((day, index) => {
            const isToday = day.day === today;
            return (
              <button
                key={day.day}
                type="button"
                onClick={() => setOpenDay(day.day)}
                aria-current={isToday ? "date" : undefined}
                className={cn(
                  "flex min-h-24 min-w-0 flex-col gap-0.5 pb-1 text-start hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  !day.inMonth && "bg-muted/50 look:bg-transparent",
                  "look:rounded-md",
                )}
              >
                {/* Its name in words; the number and what's drawn are for the eye. */}
                <span className="sr-only">
                  {[day.label, isToday ? todayLabel : null, day.summary ?? emptyLabel]
                    .filter(Boolean)
                    .join(", ")}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "mx-auto mt-1 flex size-6 items-center justify-center rounded-full text-caption tabular-nums",
                    isToday && "bg-accent font-bold text-accent-foreground",
                    !day.inMonth && !isToday && "text-muted-foreground",
                  )}
                >
                  {Number(day.day.slice(8))}
                </span>
                <span aria-hidden="true" className="flex w-full flex-col gap-0.5">
                  {Array.from({ length: day.barRows }, (_, row) => {
                    const bar = day.bars.find((each) => each.row === row);
                    if (!bar) return <span key={row} className="h-5" />;
                    const first = index === bar.startIndex;
                    const last = index === bar.startIndex + bar.span - 1;
                    return (
                      <span
                        key={row}
                        className={cn(
                          "flex h-5 items-center gap-1 overflow-hidden px-1 text-[0.6875rem] leading-none",
                          entryColours(bar.item),
                          first && !bar.continuesBefore && "ms-0.5 rounded-s",
                          last && !bar.continuesAfter && "me-0.5 rounded-e",
                          !first && "border-s-0",
                          !last && "border-e-0",
                        )}
                      >
                        {first ? <EntryText entry={bar.item} compact /> : null}
                      </span>
                    );
                  })}
                  {day.shown.map((entry, position) => (
                    <span
                      key={`${position}-${entry.id}`}
                      className={cn(
                        "mx-0.5 flex h-5 items-center gap-1 overflow-hidden rounded px-1 text-[0.6875rem] leading-none",
                        entryColours(entry),
                      )}
                    >
                      <EntryText
                        entry={{ ...entry, time: undefined, openLabel: undefined }}
                        compact
                      />
                    </span>
                  ))}
                  {day.moreLabel ? (
                    <span className="px-1 text-[0.6875rem] font-medium text-foreground">
                      {day.moreLabel}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      ))}
      <BottomSheet
        open={open !== null}
        onOpenChange={(next) => (next ? undefined : setOpenDay(null))}
        title={open?.label ?? ""}
        closeLabel={closeLabel}
      >
        {open && open.all.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {open.all.map((entry, position) => (
              <li key={`${position}-${entry.id}`}>
                <EntryLink entry={entry} className="text-body" />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-muted-foreground">{emptyLabel}</p>
        )}
      </BottomSheet>
    </section>
  );
}

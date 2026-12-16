import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { CalendarBar, CalendarEntry } from "./calendar-entry";
import { CalendarWeek, type CalendarWeekDay } from "./CalendarWeek";

const render = (element: React.ReactElement) => renderToStaticMarkup(element);

const entry = (id: string, more: Partial<CalendarEntry> = {}): CalendarEntry => ({
  id,
  title: id,
  href: `/tasks/${id}`,
  ...more,
});
const trip: CalendarBar = {
  item: entry("Trip"),
  row: 0,
  startIndex: 4,
  span: 3,
  continuesBefore: false,
  continuesAfter: true,
};
const days: CalendarWeekDay[] = Array.from({ length: 7 }, (_, index) => ({
  day: `2026-12-${13 + index}`,
  label: `Day ${13 + index}`,
  bars: index >= 4 ? [trip] : [],
  todos: index === 3 ? [entry("Sink", { color: 6 })] : [],
  timed: index === 3 ? [entry("Dentist", { time: "16:00–16:30", openLabel: "Open" })] : [],
}));

const week = (today?: string) =>
  render(
    <CalendarWeek
      label="Week of 13/12"
      days={days}
      rows={1}
      today={today}
      todayLabel="Today"
      emptyLabel="Nothing planned"
    />,
  );

describe("CalendarWeek", () => {
  it("007 AC-5.1 shows seven days from Sunday and marks today", () => {
    const html = week("2026-12-16");
    expect(html.match(/<li /g)).toHaveLength(7);
    expect(html.indexOf("Day 13")).toBeLessThan(html.indexOf("Day 19"));
    expect(html).toMatch(
      /<li aria-current="date"[^>]*><p[^>]*><span>Day 16<\/span><span[^>]*>Today</,
    );
    expect(week()).not.toContain("aria-current");
  });

  it("007 AC-5.5 every entry is a link to its page; a neutral one says Open", () => {
    const html = week();
    expect(html).toContain('href="/tasks/Sink"');
    expect(html).toContain('href="/tasks/Dentist"');
    expect(html).toContain("bg-member-6");
    expect(html).toMatch(/16:00–16:30.*Dentist.*Open/);
  });

  it("007 AC-5.4 a bar is on each of its days, rounded only at its real ends", () => {
    const html = week();
    const pieces = html.match(/<a [^>]*href="\/tasks\/Trip"[^>]*>/g)!;
    expect(pieces).toHaveLength(3);
    expect(pieces[0]).toContain("lg:rounded-s-md");
    // It goes on into next week: no rounded end.
    expect(pieces.some((piece) => piece.includes("lg:rounded-e-md"))).toBe(false);
  });

  it("007 AC-9.2 a later repeating date is faded with the repeat mark, not struck through", () => {
    const later = render(
      <CalendarWeek
        label="Week"
        days={days.map((day, index) =>
          index === 0
            ? { ...day, todos: [entry("Trash", { color: 9, repeatingLabel: "Repeats" })] }
            : day,
        )}
        rows={1}
        emptyLabel="Nothing planned"
        todayLabel="Today"
      />,
    );
    expect(later).toContain('aria-label="Repeats"');
    expect(later).toContain("border-dashed");
    expect(later).not.toContain("line-through");
  });

  it("an empty day says nothing is planned", () => {
    expect(week().match(/Nothing planned/g)).toHaveLength(3);
  });
});

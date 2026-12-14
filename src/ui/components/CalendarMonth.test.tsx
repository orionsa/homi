import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CalendarMonth, type CalendarMonthWeek } from "./CalendarMonth";

const render = (element: React.ReactElement) => renderToStaticMarkup(element);

const entry = (id: string) => ({ id, title: id, href: `/tasks/${id}` });
const week: CalendarMonthWeek = {
  start: "2026-11-29",
  rows: 0,
  days: Array.from({ length: 7 }, (_, index) => {
    const day = index < 2 ? `2026-11-${29 + index}` : `2026-12-0${index - 1}`;
    const busy = day === "2026-12-03";
    return {
      day,
      label: `Day ${day}`,
      inMonth: index >= 2,
      bars: [],
      barRows: 0,
      shown: busy ? [entry("a"), entry("b")] : [],
      moreLabel: busy ? "+1 more" : undefined,
      all: busy ? [entry("a"), entry("b"), entry("c")] : [],
      summary: busy ? "3 things" : undefined,
    };
  }),
};

const month = render(
  <CalendarMonth
    label="December 2026"
    weekdays={["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]}
    weeks={[week]}
    today="2026-12-02"
    todayLabel="Today"
    closeLabel="Close"
    emptyLabel="Nothing planned"
  />,
);

describe("CalendarMonth", () => {
  it("007 AC-5.1 the weekdays start on Sunday and days outside the month are shaded", () => {
    expect(month.indexOf(">Sun<")).toBeLessThan(month.indexOf(">Sat<"));
    expect(month.match(/bg-muted\/50/g)).toHaveLength(2);
  });

  it("007 AC-5.6 a day with more than fits shows how many more, and is one button named in words", () => {
    expect(month).toContain("+1 more");
    expect(month).toContain('<span class="sr-only">Day 2026-12-03, 3 things</span>');
    expect(month).toContain('<span class="sr-only">Day 2026-12-02, Today, Nothing planned</span>');
    expect(month.match(/<button /g)).toHaveLength(7);
    // The drawn items aren't links of their own: the day's list has them.
    expect(month).not.toContain("<a ");
  });
});

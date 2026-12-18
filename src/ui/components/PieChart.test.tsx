import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PieChart, type PieSlice } from "./PieChart";

// Spec 009, T010: spending by category as a pie (research R6).

const labels = {
  part: "Category",
  amount: "Amount",
  share: "Share",
  estimate: "Of it estimated or expected",
  estimated: "estimated",
};
const slices: PieSlice[] = [
  { key: "housing", label: "Housing", amount: 50000, color: 1, href: "/money?category=housing" },
  { key: "bills", label: "Bills", amount: 30000, estimate: 10000, color: 2 },
  { key: "car", label: "Car", amount: 20000, color: 5, href: "/money?category=car" },
];
const html = renderToStaticMarkup(
  <PieChart label="Expenses by category" slices={slices} labels={labels} />,
);

/** Each drawn piece: its slice, solid or hatched, where it starts and ends (fractions of a turn). */
function pieces(markup: string) {
  return [
    ...markup.matchAll(
      /<path [^>]*?data-slice="(\w+)" data-part="(\w+)" data-from="([\d.]+)" data-to="([\d.]+)"/g,
    ),
  ].map(([, slice, part, from, to]) => ({ slice, part, from: Number(from), to: Number(to) }));
}

describe("PieChart", () => {
  it("009 AC-3.3 a pie's slices are drawn in proportion and its rows link where they're told", () => {
    expect(pieces(html)).toEqual([
      { slice: "housing", part: "real", from: 0, to: 0.5 },
      { slice: "bills", part: "real", from: 0.5, to: 0.7 },
      { slice: "bills", part: "estimate", from: 0.7, to: 0.8 },
      { slice: "car", part: "real", from: 0.8, to: 1 },
    ]);
    // A row per slice with its name, amount and share; a link only when told.
    expect(html).toMatch(
      /<li data-slice="housing"><a href="\/money\?category=housing"[^>]*>[\s\S]*?Housing[\s\S]*?₪500.00[\s\S]*?50%[\s\S]*?<\/a><\/li>/,
    );
    expect(html).toMatch(
      /<li data-slice="bills"><div [^>]*>[\s\S]*?Bills[\s\S]*?₪300.00[\s\S]*?30%/,
    );
    expect(html).toContain('<a href="/money?category=car"');
    // Rows are big enough to tap.
    expect(html).toMatch(/<a href="\/money\?category=car" class="[^"]*min-h-11/);
  });

  it("009 AC-3.6 the trend's and the pie's estimated parts are hatched", () => {
    const pattern = html.match(/<pattern id="([^"]+)"/)![1]!;
    expect(pattern).toMatch(/^chart\w+-hatch-2$/);
    expect(html).toMatch(
      new RegExp(
        `<path d="[^"]+" fill="url\\(#${pattern}\\)"[^>]*data-slice="bills" data-part="estimate"`,
      ),
    );
    // Solid parts are in the category's colour.
    expect(html).toMatch(/fill="var\(--member-1\)"[^>]*data-slice="housing"/);
  });

  it("009 AC-3.9 every chart value is in its hidden table as text", () => {
    const table = html.match(/<table[\s\S]*<\/table>/)![0];
    expect(table).toContain("<caption>Expenses by category</caption>");
    expect(table).toContain(
      '<th scope="row">Housing</th><td><bdi dir="ltr">₪500.00</bdi></td><td>50%</td><td>—</td>',
    );
    expect(table).toContain(
      '<th scope="row">Bills</th><td><bdi dir="ltr">₪300.00</bdi></td><td>30%</td><td><bdi dir="ltr">₪100.00</bdi> (estimated)</td>',
    );
    // The drawing itself is hidden from screen readers.
    expect(html).toMatch(/<svg aria-hidden="true"/);
  });

  it("draws one slice as a whole circle, and nothing spent as an empty one", () => {
    const one = renderToStaticMarkup(
      <PieChart
        label="x"
        slices={[{ key: "a", label: "A", amount: 100, color: 3 }]}
        labels={labels}
      />,
    );
    expect(pieces(one)).toEqual([{ slice: "a", part: "real", from: 0, to: 1 }]);
    const none = renderToStaticMarkup(
      <PieChart
        label="x"
        slices={[{ key: "a", label: "A", amount: 0, color: 3 }]}
        labels={labels}
      />,
    );
    expect(pieces(none)).toEqual([]);
    expect(none).toContain('<circle cx="50" cy="50" r="50" fill="var(--muted)"');
  });
});

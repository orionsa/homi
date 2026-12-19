import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TrendChart, type TrendMonth, type TrendSeriesMonth } from "./TrendChart";

// Spec 009, T010: months as columns (research R6, R14). That the oldest
// month is at the start edge in both directions is checked in the gallery
// (tests/e2e/money-components.spec.ts).

const common = {
  label: "The last 12 months",
  estimatedLabel: "estimated",
  emptyLabel: "No data",
  monthHeader: "Month",
};
const month = (n: number) => ({
  key: `2027-0${n}`,
  label: `M${n}`,
  fullLabel: `Month ${n}`,
});
const pairs: TrendMonth[] = [
  { ...month(1), totals: null },
  { ...month(2), totals: { income: 100000, expenses: 50000, notYetReal: 0, left: 50000 } },
  { ...month(3), totals: null },
  {
    ...month(4),
    href: "/money?month=2027-04",
    totals: { income: 80000, expenses: 100000, notYetReal: 20000, left: -20000 },
  },
];
const html = renderToStaticMarkup(
  <TrendChart
    {...common}
    months={pairs}
    labels={{
      income: "Income",
      expenses: "Expenses",
      estimate: "Of it estimated",
      left: "What's left",
    }}
  />,
);

/** The markup of one month's column. */
function column(markup: string, key: string): string {
  const start = markup.indexOf(`data-month="${key}"`);
  return markup.slice(start, markup.indexOf("</li>", start));
}

describe("TrendChart, income and expenses", () => {
  it("009 AC-3.5 the trend draws empty months as gaps, not zero columns", () => {
    for (const key of ["2027-01", "2027-03"]) {
      expect(column(html, key)).toContain('data-empty="true"');
      expect(column(html, key)).not.toContain("data-part=");
    }
    expect(column(html, "2027-02")).toContain('data-empty="false"');
    // Heights against the largest amount (₪1,000.00).
    expect(column(html, "2027-02")).toMatch(/data-part="income"[^>]*height:100.00%/);
    expect(column(html, "2027-02")).toMatch(/data-part="expenses"[^>]*height:50.00%/);
    // Months in the order given (oldest first): the start edge in both directions.
    expect([...html.matchAll(/data-month="([\d-]+)"/g)].map((match) => match[1])).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
      "2027-04",
    ]);
  });

  it("009 AC-3.6 the trend's and the pie's estimated parts are hatched", () => {
    const april = column(html, "2027-04");
    // ₪800 real under ₪200 hatched.
    expect(april).toMatch(
      /data-part="estimate"[^>]*height:20.00%;background-color:var\([^"]*background-image:repeating-linear-gradient\(45deg, color-mix/,
    );
    expect(april).toMatch(/data-part="expenses"[^>]*height:80.00%/);
  });

  it("draws what's left as a marker, at the bottom in the danger colour when below zero", () => {
    expect(column(html, "2027-02")).toMatch(
      /data-part="left" data-negative="false"[^>]*bottom:50.00%/,
    );
    expect(column(html, "2027-04")).toMatch(
      /data-part="left" data-negative="true"[^>]*bottom:0.00%;background-color:var\(--danger\)/,
    );
  });

  it("links a month's column when told, named with its full name", () => {
    expect(column(html, "2027-04")).toContain(
      '<a href="/money?month=2027-04" aria-label="Month 4"',
    );
    expect(column(html, "2027-02")).not.toContain("<a ");
  });

  it("009 AC-3.9 every chart value is in its hidden table as text", () => {
    const table = html.match(/<table[\s\S]*<\/table>/)![0];
    expect(table).toContain("<caption>The last 12 months</caption>");
    expect(table).toContain(
      '<th scope="row">Month 4</th><td><bdi dir="ltr">₪800.00</bdi></td><td><bdi dir="ltr">₪1,000.00</bdi></td><td><bdi dir="ltr">₪200.00</bdi> (estimated)</td><td><bdi dir="ltr">-₪200.00</bdi></td>',
    );
    expect(table).toContain(
      '<th scope="row">Month 1</th><td>No data</td><td>No data</td><td>No data</td><td>No data</td>',
    );
  });
});

describe("TrendChart, one series", () => {
  const series: TrendSeriesMonth[] = [
    { ...month(1), value: { amount: 70000 }, reference: 80000 },
    { ...month(2), value: { amount: 90000 }, reference: 80000 },
    { ...month(3), value: null, reference: 100000 },
    { ...month(4), value: { amount: 110000, estimate: 10000 }, reference: 100000 },
  ];
  const single = renderToStaticMarkup(
    <TrendChart
      {...common}
      mode="single"
      months={series}
      color={4}
      labels={{
        value: "Food out",
        estimate: "Of it estimated",
        reference: "Budget",
        over: "Over budget",
      }}
    />,
  );

  it("draws the reference line stepping from month to month", () => {
    // Against the largest amount, ₪1,100.00: ₪800 is 72.73%, ₪1,000 is 90.91%.
    expect(column(single, "2027-01")).toMatch(/data-part="reference"[^>]*bottom:72.73%/);
    expect(column(single, "2027-03")).toMatch(/data-part="reference"[^>]*bottom:90.91%/);
    expect(column(single, "2027-03")).not.toContain('data-part="value"');
  });

  it("says Over budget in words on a column above its line, and only there", () => {
    expect(column(single, "2027-01")).not.toContain("Over budget");
    expect(column(single, "2027-02")).toMatch(
      /data-part="over"[^>]*bottom:81.82%[\s\S]*?>Over budget</,
    );
    expect(column(single, "2027-04")).toMatch(
      /data-part="over"[^>]*bottom:100.00%[\s\S]*?>Over budget</,
    );
    expect(column(single, "2027-04")).toMatch(/data-part="estimate"[^>]*height:9.09%/);
    const table = single.match(/<table[\s\S]*<\/table>/)![0];
    expect(table).toContain(
      '<th scope="row">Month 2 (Over budget)</th><td><bdi dir="ltr">₪900.00</bdi></td><td><bdi dir="ltr">₪0.00</bdi></td><td><bdi dir="ltr">₪800.00</bdi></td>',
    );
  });
});

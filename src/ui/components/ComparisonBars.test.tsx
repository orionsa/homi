import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ComparisonBars } from "./ComparisonBars";

// Spec 009, T010: how each category changed between two months (research R6, R13).

const html = renderToStaticMarkup(
  <ComparisonBars
    label="Compared with last month"
    rows={[
      { key: "food", label: "Food out", change: 40000, percent: 30, href: "/money?category=food" },
      { key: "gifts", label: "Gifts", change: 20000, percent: "new" },
      { key: "car", label: "Car", change: -10000, percent: -100 },
    ]}
    labels={{
      part: "Category",
      change: "Change",
      percent: "Percent",
      new: "new",
      estimated: "estimated",
    }}
  />,
);

function row(key: string): string {
  const start = html.indexOf(`data-row="${key}"`);
  return html.slice(start, html.indexOf("</li>", start));
}

describe("ComparisonBars", () => {
  it("draws a bar up or down from the zero line in the middle, against the largest change", () => {
    expect(row("food")).toMatch(
      /data-part="up" class="absolute inset-y-0 start-1\/2[^"]*" style="width:50.00%/,
    );
    expect(row("gifts")).toMatch(/data-part="up"[^>]*width:25.00%/);
    expect(row("car")).toMatch(
      /data-part="down" class="absolute inset-y-0 end-1\/2[^"]*" style="width:12.50%/,
    );
  });

  it("writes each change with its sign in shekels and percent, or new", () => {
    expect(row("food")).toMatch(/>\+₪400.00<\/bdi>[\s\S]*>\+30%</);
    expect(row("gifts")).toMatch(/>\+₪200.00<\/bdi>[\s\S]*>new</);
    expect(row("car")).toMatch(/>-₪100.00<\/bdi>[\s\S]*>-100%</);
    expect(row("food")).toContain('<a href="/money?category=food"');
  });

  it("009 AC-3.9 every chart value is in its hidden table as text", () => {
    const table = html.match(/<table[\s\S]*<\/table>/)![0];
    expect(table).toContain("<caption>Compared with last month</caption>");
    expect(table).toContain('<th scope="row">Food out</th><td>+₪400.00</td><td>+30%</td>');
    expect(table).toContain('<th scope="row">Gifts</th><td>+₪200.00</td><td>new</td>');
    expect(table).toContain('<th scope="row">Car</th><td>-₪100.00</td><td>-100%</td>');
  });
});

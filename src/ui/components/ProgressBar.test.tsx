import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProgressBar, type ProgressBarProps } from "./ProgressBar";

// Spec 009, T009: a budget's bar (research R6). How it looks at phone size
// in both directions is checked in the gallery (tests/e2e/money-components.spec.ts).

const labels: ProgressBarProps["labels"] = {
  part: "Part",
  amount: "Amount",
  value: "Spent",
  estimate: "Of it estimated or expected",
  max: "Budget",
  estimated: "estimated",
  overBy: (amount) => `Over budget by ${amount}`,
};

const render = (props: Partial<ProgressBarProps>) =>
  renderToStaticMarkup(
    <ProgressBar label="Food out" value={40000} max={100000} labels={labels} {...props} />,
  );

/** The width a part is drawn at, or null when it isn't drawn. */
function widthOf(html: string, part: "real" | "estimate"): string | null {
  const match = html.match(new RegExp(`data-part="${part}"[^>]*?width:([\\d.]+%)`));
  return match ? match[1]! : null;
}

describe("ProgressBar", () => {
  it("fills from the start edge by the share of the budget spent", () => {
    const html = render({});
    expect(html).toContain('class="absolute inset-y-0 start-0"');
    expect(widthOf(html, "real")).toBe("40.00%");
    expect(widthOf(html, "estimate")).toBeNull();
    expect(html).not.toContain("Over budget");
  });

  it("009 AC-3.6 the estimated part is hatched and labelled estimated", () => {
    const html = render({ value: 85000, estimate: 25000, tone: "warning" });
    // Real ₪600 then the estimated ₪250 after it.
    expect(widthOf(html, "real")).toBe("60.00%");
    expect(widthOf(html, "estimate")).toBe("25.00%");
    expect(html).toMatch(/data-part="estimate"[^>]*inset-inline-start:60.00%/);
    // The one hatch pattern, in the tone's colour.
    expect(html).toMatch(
      /data-part="estimate"[^>]*background-color:var\(--warning\);background-image:repeating-linear-gradient\(45deg, color-mix\(in srgb, var\(--warning\) 55%, var\(--card\)\) 0 1.5px, transparent 1.5px 5.5px\)/,
    );
    expect(html).toContain(
      '<th scope="row">Of it estimated or expected</th><td><bdi dir="ltr">₪250.00</bdi> (estimated)</td>',
    );
  });

  it("009 AC-4.3 an over-budget bar says Over budget in words, not only by colour", () => {
    const html = render({ value: 110000, estimate: 10000, tone: "over" });
    // Full, never past the end.
    expect(widthOf(html, "real")).toBe("100.00%");
    expect(widthOf(html, "estimate")).toBeNull();
    expect(html).toContain('<span class="text-caption font-semibold text-danger">');
    expect(html).toContain("Over budget by ₪100.00");
    // In the visible text, not only the hidden table.
    expect(html.replace(/<table[\s\S]*<\/table>/, "")).toContain("Over budget by ₪100.00");
  });

  it("009 AC-3.9 every chart value is in its hidden table as text", () => {
    const html = render({ value: 85000, estimate: 25000, tone: "warning" });
    const table = html.match(/<table[\s\S]*<\/table>/)![0];
    expect(table).toContain("<caption>Food out</caption>");
    expect(table).toContain('<th scope="row">Spent</th><td><bdi dir="ltr">₪850.00</bdi></td>');
    expect(table).toContain('<th scope="row">Budget</th><td><bdi dir="ltr">₪1,000.00</bdi></td>');
    // The drawn bar itself is hidden from screen readers: the table says it.
    expect(html).toMatch(/^<div class="flex w-full flex-col gap-1"><div aria-hidden="true"/);
  });

  it("draws an estimated part only as far as the end of the bar", () => {
    // ₪900 real and ₪200 estimated on ₪1,000: 90% solid, the last 10% hatched.
    const html = render({ value: 110000, estimate: 20000, tone: "over" });
    expect(widthOf(html, "real")).toBe("90.00%");
    expect(widthOf(html, "estimate")).toBe("10.00%");
  });
});

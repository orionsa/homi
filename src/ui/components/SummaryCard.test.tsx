import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { formatMoney } from "@/lib/format";

import { HeroPanel } from "./HeroPanel";
import { shareBars, SummaryBars, type SummaryBarsProps } from "./SummaryBars";
import { numberSize, SummaryCard } from "./SummaryCard";

const sentence = "Next: dentist in 40 minutes, at 08:30, Noa.";
const bars = (props: SummaryBarsProps) => renderToStaticMarkup(<SummaryBars {...props} />);
const count = (html: string, part: string) => html.split(`data-bar="${part}"`).length - 1;

/** What a screen reader is given: the text outside anything hidden from it. */
function heard(html: string): string {
  const drawing = html.lastIndexOf("<", html.indexOf('aria-hidden="true"'));
  return html.slice(0, drawing).replace(/<[^>]+>/g, "");
}

describe("SummaryCard", () => {
  it("012 AC-3.7 the card reads one sentence, and the bars are hidden from screen readers", () => {
    const html = renderToStaticMarkup(
      <SummaryCard
        label="Next in"
        value="40"
        unit="min"
        title="Dentist"
        details={["08:30"]}
        people={[{ name: "Noa Levi", label: "Noa", color: 3 }]}
        sentence={sentence}
        bars={<SummaryBars kind="share" of={5} filled={2} hatched={1} />}
      />,
    );
    expect(heard(html)).toBe(sentence);
    // Everything after the sentence is inside the one hidden drawing.
    expect(html).toMatch(/<span class="sr-only">[^<]+<\/span><span aria-hidden="true"/);
    expect(html).not.toContain("<a ");
    expect(html.indexOf('data-testid="summary-bars-share"')).toBeGreaterThan(
      html.indexOf('aria-hidden="true"'),
    );
  });

  it("012 AC-3.7 with a link, the whole card is that one link, named by the sentence", () => {
    const html = renderToStaticMarkup(
      <SummaryCard label="Next at" value="16:30" sentence={sentence} href="/tasks/1" />,
    );
    expect(html).toMatch(/^<a [^>]*href="\/tasks\/1"/);
    expect(html).toMatch(/<\/a>$/);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(heard(html)).toBe(sentence);
  });

  it("012 AC-3.7 a warning is in words", () => {
    const html = renderToStaticMarkup(
      <SummaryCard label="Expenses" value="₪10.00" sentence="…" chip="₪240.00 over budget" />,
    );
    expect(html).toContain("₪240.00 over budget");
  });

  it("the number gets smaller as it gets longer", () => {
    expect(numberSize("7")).toBe("large");
    expect(numberSize("7", "of 12")).toBe("large");
    expect(numberSize("16:30")).toBe("large");
    expect(numberSize(formatMoney(188_000))).toBe("medium");
    expect(numberSize(formatMoney(1_234_500))).toBe("small");
    expect(numberSize(formatMoney(123_456_789))).toBe("small");
  });

  it("a typed title keeps its own direction, and three people are drawn before +2", () => {
    const people = ["Noa", "Dan", "Avi", "Gal", "Tom"].map((name) => ({
      name,
      label: name,
      color: 1 as const,
    }));
    const html = renderToStaticMarkup(
      <SummaryCard label="Next" value="24" sentence="…" title="אסיפה" people={people} />,
    );
    expect(html).toMatch(/dir="auto"[^>]*line-clamp-2[^>]*>אסיפה/);
    expect(html.match(/role="img"/g)).toHaveLength(3);
    expect(html).toContain("+2");
  });
});

describe("SummaryBars", () => {
  it("a day's timeline draws a bar per half hour, with now marked", () => {
    const html = bars({
      kind: "timeline",
      slots: [null, 3, "neutral", null],
      nowIndex: 1,
      startLabel: "07:00",
      endLabel: "09:00",
    });
    expect([count(html, "empty"), count(html, "filled")]).toEqual([2, 2]);
    expect(html).toContain("bg-member-bar-3");
    expect(html.match(/data-now=/g)).toHaveLength(1);
    const outside = bars({
      kind: "timeline",
      slots: [null],
      nowIndex: null,
      startLabel: "07:00",
      endLabel: "07:30",
    });
    expect(outside).not.toContain("data-now=");
  });

  it("a week's columns draw a block per thing, at most four, with today marked", () => {
    const html = bars({
      kind: "columns",
      columns: [
        { letter: "S", count: 0, current: false },
        { letter: "M", count: 3, current: true },
        { letter: "T", count: 9, current: false },
      ],
    });
    expect([count(html, "empty"), count(html, "filled")]).toEqual([1, 3 + 4]);
    expect(html.match(/data-current=/g)).toHaveLength(1);
  });

  it("a share draws its solid, hatched and empty bars", () => {
    const html = bars({ kind: "share", of: 20, filled: 7, hatched: 3 });
    expect([count(html, "filled"), count(html, "hatched"), count(html, "empty")]).toEqual([
      7, 3, 10,
    ]);
    expect(html).toContain("repeating-linear-gradient");
  });

  it("a share at 0, at 1% and at 100%, and never full or empty by rounding", () => {
    const share = (value: number, estimate = 0) => shareBars({ of: 20, value, max: 100, estimate });
    expect(share(0)).toEqual({ filled: 0, hatched: 0 });
    expect(share(1)).toEqual({ filled: 1, hatched: 0 });
    expect(share(50)).toEqual({ filled: 10, hatched: 0 });
    expect(share(99)).toEqual({ filled: 19, hatched: 0 });
    expect(share(100)).toEqual({ filled: 20, hatched: 0 });
    expect(share(180)).toEqual({ filled: 20, hatched: 0 });
    expect(shareBars({ of: 1, value: 5, max: 10, estimate: 2 })).toEqual({ filled: 1, hatched: 0 });
    expect(shareBars({ of: 20, value: 5, max: 0 })).toEqual({ filled: 0, hatched: 0 });
  });

  it("012 AC-1.7 the estimated part is hatched, and neither part disappears by rounding", () => {
    const share = (value: number, estimate: number) =>
      shareBars({ of: 20, value, max: 100, estimate });
    expect(share(50, 20)).toEqual({ filled: 6, hatched: 4 });
    expect(share(50, 1)).toEqual({ filled: 9, hatched: 1 });
    expect(share(50, 49)).toEqual({ filled: 1, hatched: 9 });
    expect(share(50, 50)).toEqual({ filled: 0, hatched: 10 });
    expect(share(120, 60)).toEqual({ filled: 10, hatched: 10 });
  });
});

describe("HeroPanel", () => {
  it("012 AC-3.9 colours what's inside only in the new look", () => {
    const html = renderToStaticMarkup(<HeroPanel>inside</HeroPanel>);
    expect(html).toContain("on-hero");
    expect(html).toContain("look:bg-hero");
    expect(html).not.toMatch(/ bg-hero/);
  });
});

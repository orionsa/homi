import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AmountInput, read } from "./AmountInput";
import { CategoryPicker } from "./CategoryPicker";
import { MonthSwitcher } from "./MonthSwitcher";
import { SegmentedControl } from "./SegmentedControl";

// Spec 003, T006: the money entry components. Typing, leaving the field,
// arrow keys and mirroring are checked in a real browser in
// tests/e2e/money-components.spec.ts and tests/e2e/gallery.spec.ts.

const render = (element: React.ReactElement) => renderToStaticMarkup(element);
const noop = () => {};

describe("AmountInput", () => {
  const html = render(
    <AmountInput
      label="Amount"
      errorMessage={(error) => `error: ${error}`}
      name="amount"
      defaultValue={125050}
    />,
  );

  it("opens the decimal keypad and types left to right", () => {
    expect(html).toMatch(/<input(?=[^>]*inputMode="decimal")(?=[^>]*dir="ltr")[^>]*>/);
    expect(html).toContain('autoComplete="off"');
  });

  it("shows ₪ at the start of the line, before the field", () => {
    expect(html.indexOf("₪")).toBeGreaterThan(-1);
    expect(html.indexOf("₪")).toBeLessThan(html.indexOf("<input"));
  });

  it("puts an amount in agorot back as plain digits for editing", () => {
    expect(html).toContain('value="1250.50"');
    expect(html).toContain('name="amount"');
  });

  it("shows no error before the person has typed", () => {
    expect(html).not.toContain("aria-invalid");
    expect(html).not.toContain("error:");
  });

  it("shows an error from elsewhere, linked to the field", () => {
    const withError = render(
      <AmountInput label="Amount" errorMessage={noopMessage} error="Refund too large" />,
    );
    expect(withError).toContain('aria-invalid="true"');
    expect(withError).toMatch(/aria-describedby="[^"]*-error"/);
    expect(withError).toContain("Refund too large");
  });

  it("005 AC-2.4 takes 0 only where it's allowed (a receipt's must or not-must part)", () => {
    expect(read("0", false)).toEqual({ ok: false, error: "zero" });
    expect(read("0", true)).toEqual({ ok: true, agorot: 0 });
    expect(read("0.00", true)).toEqual({ ok: true, agorot: 0 });
    expect(read("12.50", true)).toEqual({ ok: true, agorot: 1250 });
    // Everything else is still refused, as without it.
    expect(read("", true)).toEqual({ ok: false, error: "empty" });
    expect(read("-1", true)).toEqual({ ok: false, error: "negative" });
  });

  it("005 AC-2.4 the field itself shows 0 as fine with allowZero, and says what's wrong on a submit", () => {
    const zero = (allowZero: boolean) =>
      render(
        <AmountInput
          label="Must"
          errorMessage={(error) => `error: ${error}`}
          defaultValue={0}
          allowZero={allowZero}
          required
          showError
        />,
      );
    expect(zero(true)).not.toContain("error:");
    expect(zero(false)).toContain("error: zero");
    // An untouched required field says so once the form is submitted (showError),
    // not before.
    const empty = (showError: boolean) =>
      render(
        <AmountInput
          label="Must"
          errorMessage={(error) => `error: ${error}`}
          required
          allowZero
          showError={showError}
        />,
      );
    expect(empty(true)).toContain("error: empty");
    expect(empty(false)).not.toContain("error:");
  });

  it("can take the focus when it appears", () => {
    const focused = render(<AmountInput label="Amount" errorMessage={noopMessage} autoFocus />);
    expect(focused.toLowerCase()).toContain("autofocus");
  });
});

function noopMessage() {
  return "";
}

describe("SegmentedControl", () => {
  const html = render(
    <SegmentedControl
      legend="Must or nice-to-have"
      options={[
        { value: "must", label: "Must" },
        { value: "nice", label: "Nice-to-have" },
      ]}
      value="nice"
      onChange={noop}
      name="isMust"
    />,
  );

  it("is one named group of radio buttons, sent under the form name", () => {
    expect(html).toContain("<fieldset");
    expect(html).toMatch(/<legend[^>]*>Must or nice-to-have<\/legend>/);
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    expect(html.match(/name="isMust"/g)).toHaveLength(2);
  });

  it("marks the chosen one, filled with the house accent", () => {
    expect(html).toMatch(/<input(?=[^>]*value="nice")(?=[^>]*checked="")[^>]*>/);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toMatch(/bg-accent text-accent-foreground[^"]*">Nice-to-have/);
  });

  it("gives every choice a tap area at least 44 px tall and wide", () => {
    expect(html.match(/<label class="[^"]*min-h-11 min-w-11/g)).toHaveLength(2);
  });
});

describe("CategoryPicker", () => {
  const html = render(
    <CategoryPicker
      legend="Category"
      categories={[
        { id: "c1", name: "Housing", emoji: "🏠", color: 1 },
        { id: "c2", name: "Supermarket and pharmacy", emoji: "🛒", color: 3 },
        { id: "c3", name: "סופר", emoji: "🧺", color: 5 },
      ]}
      value="c2"
      onChange={noop}
      name="categoryId"
    />,
  );

  it("is a grid of radio buttons, one per category given, sending its id", () => {
    expect(html).toContain("grid-cols-4");
    expect(html.match(/type="radio"/g)).toHaveLength(3);
    expect(html.match(/name="categoryId"/g)).toHaveLength(3);
    expect(html).toMatch(/<input(?=[^>]*value="c2")(?=[^>]*checked="")[^>]*>/);
  });

  it("shows the emoji (hidden from screen readers) and the name, which keeps its own direction", () => {
    expect(html).toMatch(/aria-hidden="true"[^>]*>🛒</);
    expect(html).toContain("<bdi>סופר</bdi>");
    expect(html).toContain("bg-member-3");
  });

  it("outlines the chosen one in the house accent", () => {
    expect(html.match(/border-accent/g)).toHaveLength(1);
  });

  it("gives each category a tap area at least 44 × 44", () => {
    expect(html.match(/<label class="[^"]*min-h-20 min-w-11/g)).toHaveLength(3);
  });
});

describe("MonthSwitcher", () => {
  const switcher = (locale: string) =>
    render(
      <MonthSwitcher
        month="2027-01"
        locale={locale}
        hrefFor={(month) => `/money?month=${month}`}
        label="Month"
        previousLabel="Previous month"
        nextLabel="Next month"
      />,
    );

  it("links to the previous and next month, across the turn of the year", () => {
    const html = switcher("en");
    expect(html).toMatch(
      /<a(?=[^>]*href="\/money\?month=2026-12")(?=[^>]*aria-label="Previous month")/,
    );
    expect(html).toMatch(
      /<a(?=[^>]*href="\/money\?month=2027-02")(?=[^>]*aria-label="Next month")/,
    );
  });

  it("names the month in the person's language", () => {
    expect(switcher("en")).toContain("January 2027");
    expect(switcher("he")).toContain("ינואר 2027");
  });

  it("is a named navigation with arrows that point the reading way and 44 × 44 links", () => {
    const html = switcher("he");
    expect(html).toContain('<nav aria-label="Month"');
    expect(html.match(/rtl:-scale-x-100/g)).toHaveLength(2);
    expect(html.match(/<a[^>]*class="[^"]*size-11/g)).toHaveLength(2);
  });
});

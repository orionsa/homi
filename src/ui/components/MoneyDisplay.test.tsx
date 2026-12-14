import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Combobox, comboboxItems } from "./Combobox";
import { MoneyRow } from "./MoneyRow";
import { SummaryTiles } from "./SummaryTiles";

// Spec 003, T007: suggest-or-create, a money row and the month's tiles.
// Typing, picking and creating in a real browser are checked in
// tests/e2e/money-components.spec.ts.

const render = (element: React.ReactElement) => renderToStaticMarkup(element);
const noop = () => {};

const tags = [
  { id: "t1", name: "Summer trip" },
  { id: "t2", name: "Bar mitzvah" },
  { id: "t3", name: "Renovation" },
  { id: "t4", name: "סוכות" },
];

describe("comboboxItems", () => {
  it("suggests the house's names that contain the typed text, ignoring case", () => {
    expect(comboboxItems(tags, [], "TRIP")).toEqual([
      { id: "t1", name: "Summer trip" },
      { id: null, name: "TRIP" },
    ]);
    expect(comboboxItems(tags, [], "סוכ")).toContainEqual({ id: "t4", name: "סוכות" });
  });

  it("offers every name, up to six, before anything is typed, and no 'Create'", () => {
    expect(comboboxItems(tags, [], "")).toHaveLength(4);
    const many = Array.from({ length: 10 }, (_, n) => ({ id: `m${n}`, name: `Tag ${n}` }));
    expect(comboboxItems(many, [], "")).toHaveLength(6);
  });

  it("offers 'Create' for a new name, tidied, and not for a name the house already has", () => {
    expect(comboboxItems(tags, [], "  Camping   2027 ")).toEqual([
      { id: null, name: "Camping 2027" },
    ]);
    expect(comboboxItems(tags, [], "renovation")).toEqual([{ id: "t3", name: "Renovation" }]);
  });

  it("leaves out what's already chosen, and doesn't offer to create it again", () => {
    const chosen = [
      { id: "t1", name: "Summer trip" },
      { id: null, name: "Camping" },
    ];
    expect(comboboxItems(tags, chosen, "")).not.toContainEqual({ id: "t1", name: "Summer trip" });
    expect(comboboxItems(tags, chosen, "camping")).toEqual([]);
  });

  it("005 AC-1.3 with createFirst, 'Create' comes first, so Enter adds what was typed", () => {
    const items = [{ id: "m1", name: "Milk" }];
    expect(comboboxItems(items, [], "mil", { createFirst: true })).toEqual([
      { id: null, name: "mil" },
      { id: "m1", name: "Milk" },
    ]);
    // The exact name of a suggestion is that suggestion, not a new one.
    expect(comboboxItems(items, [], "milk", { createFirst: true })).toEqual([
      { id: "m1", name: "Milk" },
    ]);
  });

  it("005 AC-1.3 with createFirst, a typed name that's a suggestion comes first, not the most used", () => {
    const items = [
      { id: "c1", name: "Chocolate milk" },
      { id: "m1", name: "Milk" },
    ];
    expect(comboboxItems(items, [], " MILK ", { createFirst: true })).toEqual([
      { id: "m1", name: "Milk" },
      { id: "c1", name: "Chocolate milk" },
    ]);
    // Without createFirst the order stays as given.
    expect(comboboxItems(items, [], "milk").map((item) => item.id)).toEqual(["c1", "m1"]);
  });

  it("shows at most six suggestions, or as many as the field asks for", () => {
    const many = Array.from({ length: 10 }, (_, index) => ({
      id: `i${index}`,
      name: `Item ${index}`,
    }));
    expect(comboboxItems(many, [], "item")).toHaveLength(7);
    expect(comboboxItems(many, [], "item", { maxSuggestions: 8 })).toHaveLength(9);
  });
});

describe("Combobox", () => {
  const html = render(
    <Combobox
      label="Tags"
      options={tags}
      value={[
        { id: "t2", name: "Bar mitzvah" },
        { id: null, name: "Camping" },
      ]}
      onChange={noop}
      multiple
      createLabel={(name) => `Create "${name}"`}
      removeLabel={(name) => `Remove ${name}`}
      maxLength={40}
      name="tagIds"
    />,
  );

  it("is a combobox that controls a listbox, closed at first", () => {
    expect(html).toMatch(
      /<input(?=[^>]*role="combobox")(?=[^>]*aria-expanded="false")(?=[^>]*aria-autocomplete="list")[^>]*>/,
    );
    const controls = /aria-controls="([^"]+)"/.exec(html)?.[1];
    expect(html).toMatch(new RegExp(`<ul id="${controls}" role="listbox"[^>]*hidden`));
    expect(html).toMatch(/<label for="([^"]+)"[^>]*>Tags<\/label>/);
  });

  it("shows each chosen one as a chip with a named remove button", () => {
    expect(html).toContain('aria-label="Remove Bar mitzvah"');
    expect(html).toContain('aria-label="Remove Camping"');
  });

  it("sends the chosen ids, and the new names to create, with the form", () => {
    expect(html).toContain('<input type="hidden" name="tagIds" value="t2"/>');
    expect(html).toContain('<input type="hidden" name="tagIdsNew" value="Camping"/>');
  });

  it("shows chosen names in their own direction, cut rather than pushing the page sideways", () => {
    expect(html).toContain('<span dir="auto" class="inline-block max-w-full truncate');
    expect(html.match(/data-slot="badge" class="[^"]*max-w-full/g)).toHaveLength(2);
  });

  it("a disabled one shows its choices without remove buttons", () => {
    const disabled = render(
      <Combobox
        label="Store"
        options={tags}
        value={[{ id: "t1", name: "Summer trip" }]}
        onChange={noop}
        createLabel={(name) => name}
        removeLabel={(name) => `Remove ${name}`}
        maxLength={40}
        disabled
      />,
    );
    expect(disabled).toContain("Summer trip");
    expect(disabled).not.toContain("Remove Summer trip");
    expect(disabled).toMatch(/<input[^>]*role="combobox"[^>]*disabled=""/);
  });

  it("shows an error under the field, tied to it, and takes a given id (the finish form, spec 005)", () => {
    const withError = render(
      <Combobox
        id="finish-store"
        label="Store"
        options={tags}
        value={[]}
        onChange={noop}
        createLabel={(name) => name}
        removeLabel={(name) => `Remove ${name}`}
        maxLength={40}
        error="Choose a store"
      />,
    );
    expect(withError).toMatch(
      /<input(?=[^>]*id="finish-store")(?=[^>]*aria-invalid="true")(?=[^>]*aria-describedby="finish-store-error")[^>]*>/,
    );
    expect(withError).toContain('<p id="finish-store-error" role="alert"');
    expect(withError).toContain("Choose a store");
    expect(html).not.toContain("aria-invalid");
  });

  it("limits a new name to the database's length", () => {
    expect(html).toContain('maxLength="40"');
  });
});

describe("MoneyRow", () => {
  const html = render(
    <MoneyRow
      amount={125050}
      label="Electricity"
      detail="12/03/2027 · Bills"
      emoji="💡"
      person={{ name: "דנה כהן", color: 6 }}
      statuses={[
        { label: "Estimate", tone: "estimate" },
        { label: "Refunded", tone: "success" },
      ]}
      href="/money/expenses/e1"
    />,
  );

  it("is a link to the record, at least 44 px tall", () => {
    expect(html).toMatch(/^<a(?=[^>]*href="\/money\/expenses\/e1")(?=[^>]*min-h-11)/);
  });

  it("shows the amount as ₪1,250.50, in its own direction", () => {
    expect(html).toContain('<bdi dir="ltr"');
    expect(html).toContain(">₪1,250.50</bdi>");
  });

  it("names the payer's avatar and shows the status chips by name", () => {
    expect(html).toContain('aria-label="דנה כהן"');
    expect(html).toContain("<span>Estimate</span>");
    expect(html).toContain("<span>Refunded</span>");
    expect(html).toContain("border-dashed");
  });

  it("keeps the emoji from screen readers", () => {
    expect(html).toMatch(/aria-hidden="true"[^>]*>💡</);
  });
});

describe("SummaryTiles", () => {
  const labels = { income: "Income", expenses: "Expenses", left: "What's left" };

  it("shows income, expenses and what's left as a list of names and amounts", () => {
    const html = render(
      <SummaryTiles income={1845000} expenses={1203050} left={641950} labels={labels} />,
    );
    expect(html.match(/<dt/g)).toHaveLength(3);
    expect(html).toContain("₪18,450.00");
    expect(html).toContain("₪12,030.50");
    expect(html).toContain("₪6,419.50");
    expect(html).not.toContain("text-danger");
  });

  it("keeps the minus sign when what's left is below zero, in the danger colour", () => {
    const html = render(
      <SummaryTiles income={500000} expenses={623450} left={-123450} labels={labels} />,
    );
    expect(html).toMatch(/<bdi dir="ltr" class="[^"]*text-danger[^"]*">-₪1,234.50<\/bdi>/);
  });

  it("says how much is estimated or expected, and marks the month", () => {
    const html = render(
      <SummaryTiles
        income={0}
        expenses={42000}
        left={-42000}
        labels={labels}
        expensesNote="₪420.00 of it estimated or expected"
        estimatesMark="Includes estimates"
      />,
    );
    expect(html).toContain("₪420.00 of it estimated or expected");
    expect(html).toContain("<span>Includes estimates</span>");
  });
});

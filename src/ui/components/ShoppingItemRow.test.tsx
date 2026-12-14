import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ShoppingItemRow } from "./ShoppingItemRow";

const render = (element: React.ReactElement) => renderToStaticMarkup(element);
const noop = () => {};

const full = {
  name: "Milk",
  quantity: "2",
  note: "The 3% one",
  notMustLabel: "Not-must",
  carriedOverLabel: "Carried over",
  addedBy: { name: "Dana Levi", color: 3 as const, label: "Added by Dana" },
  onOpen: noop,
};
const shop = { mode: "shop" as const, onCheckedChange: noop, openLabel: "Edit Milk" };

describe("ShoppingItemRow", () => {
  it("005 AC-2.1 in shopping mode: the large checkbox, named by the item, and a named open button", () => {
    const html = render(<ShoppingItemRow {...shop} checked={false} {...full} />);
    expect(html).toMatch(/<button[^>]*role="checkbox"[^>]*class="[^"]*size-14/);
    // The typed name keeps its own direction, and the details are read after it.
    expect(html).toMatch(/<label[^>]*><bdi>Milk<\/bdi><\/label>/);
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(describedBy).toBeTruthy();
    expect(html).toContain(`id="${describedBy}"`);
    expect(html).toContain('aria-label="Edit Milk"');
    expect(render(<ShoppingItemRow {...shop} checked {...full} />)).toContain(
      'aria-checked="true"',
    );
  });

  it("005 AC-1.6 on the list, an item checked in shopping mode says it's in the cart", () => {
    expect(render(<ShoppingItemRow mode="list" {...full} inCartLabel="In the cart" />)).toContain(
      ">In the cart<",
    );
    expect(render(<ShoppingItemRow mode="list" {...full} />)).not.toContain("In the cart");
  });

  it("005 AC-2.1 the row's chips have accessible names: not-must, carried over, added by", () => {
    const html = render(<ShoppingItemRow mode="list" {...full} />);
    expect(html).toContain(">Not-must<");
    expect(html).toContain(">Carried over<");
    // The visible label is read; the avatar is hidden so the name isn't read twice.
    expect(html).toMatch(/Added by Dana/);
    expect(html).toMatch(/<span aria-hidden="true" class="shrink-0"><span[^>]*role="img"/);
  });

  it("on the list the whole row is one button that opens the item, with the typed text in its own direction", () => {
    const html = render(<ShoppingItemRow mode="list" {...full} />);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toMatch(/^<button type="button"/);
    expect(html).toContain("<bdi>Milk</bdi>");
    expect(html).toContain("<bdi>2</bdi>");
    expect(html).toContain("<bdi>The 3% one</bdi>");
    expect(html).not.toContain('role="checkbox"');
  });

  it("shows only what's there: a bare item has no details line", () => {
    const html = render(<ShoppingItemRow mode="list" name="Bread" onOpen={noop} />);
    expect(html).not.toContain("Not-must");
    expect(html).not.toContain("text-caption");
  });

  it("is disabled for real in both modes", () => {
    expect(render(<ShoppingItemRow mode="list" {...full} disabled />)).toMatch(
      /^<button[^>]* disabled=""/,
    );
    const shopping = render(<ShoppingItemRow {...shop} checked={false} {...full} disabled />);
    expect(shopping.match(/ disabled=""/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("FR-010 uses only start and end, never left or right", () => {
    for (const html of [
      render(<ShoppingItemRow mode="list" {...full} />),
      render(<ShoppingItemRow {...shop} checked {...full} />),
    ]) {
      expect(html).not.toMatch(/\b(ml|mr|pl|pr|left|right)-/);
    }
  });
});

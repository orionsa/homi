import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { endOfLine, lineAt, SuggestingTextArea } from "./SuggestingTextArea";

// Spec 014, T003. Typing, pasting, the keys and picking in a real browser are
// checked in tests/e2e/suggesting-text-area.spec.ts.

const noop = () => {};
const render = (props: Partial<React.ComponentProps<typeof SuggestingTextArea>> = {}) =>
  renderToStaticMarkup(
    <SuggestingTextArea
      label="Items"
      value=""
      onChange={noop}
      suggestions={[]}
      onPick={noop}
      submitLabel="Add"
      onSubmit={noop}
      {...props}
    />,
  );
const attribute = (html: string, tag: string, name: string) =>
  html.match(new RegExp(`<${tag}[^>]* ${name}="([^"]*)"`))?.[1];

describe("SuggestingTextArea", () => {
  it("014 AC-1.7 knows which line the cursor is on, and where it ends", () => {
    const text = "milk\npi\n\nrice";
    expect([0, 4, 5, 7, 8, 9, 13].map((position) => lineAt(text, position))).toEqual([
      0, 0, 1, 1, 2, 3, 3,
    ]);
    expect([0, 1, 2, 3].map((line) => endOfLine(text, line))).toEqual([4, 7, 8, 13]);
  });

  it("ties the label, hint and error to the field", () => {
    const html = render({ hint: "One per line", error: "Too long" });
    const id = attribute(html, "textarea", "id");
    expect(attribute(html, "label", "for")).toBe(id);
    expect(attribute(html, "textarea", "aria-describedby")).toBe(`${id}-hint ${id}-error`);
    expect(attribute(html, "textarea", "aria-invalid")).toBe("true");
    expect(html).toContain('role="alert"');
    expect(render()).not.toContain("aria-invalid");
  });

  it("is a text box with a list of suggestions, closed at first, in the text's own direction", () => {
    const html = render({ suggestions: ["Milk"] });
    expect(attribute(html, "textarea", "aria-controls")).toBe(attribute(html, "ul", "id"));
    expect(html).toMatch(/<ul[^>]* hidden=""/);
    expect(attribute(html, "textarea", "dir")).toBe("auto");
    expect(html).not.toContain("aria-activedescendant");
  });

  it("the button is disabled when asked, and busy while saving; the field stays usable", () => {
    expect(render({ submitDisabled: true })).toMatch(/<button[^>]* disabled=""/);
    const busy = render({ busy: true });
    expect(busy).toMatch(/<button[^>]* aria-busy="true"/);
    expect(busy).not.toMatch(/<textarea[^>]* disabled/);
    expect(render()).not.toMatch(/<button[^>]* disabled=""/);
  });

  it("has a row for each line, up to eight", () => {
    expect(attribute(render(), "textarea", "rows")).toBe("1");
    expect(attribute(render({ value: "a\nb\nc" }), "textarea", "rows")).toBe("3");
    expect(attribute(render({ value: "a\n".repeat(20) }), "textarea", "rows")).toBe("8");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Checkbox } from "./Checkbox";

const render = (element: React.ReactElement) => renderToStaticMarkup(element);

describe("Checkbox", () => {
  it("AC-3.6 is announced as a checkbox, named by its visible label", () => {
    const html = render(<Checkbox checked={false} label="Milk" id="milk" />);
    expect(html).toContain('role="checkbox"');
    expect(html).toContain('id="milk"');
    expect(html).toContain('<label for="milk"');
    expect(html).toMatch(/<label[^>]*>Milk<\/label>/);
  });

  it("AC-3.6 the label is clickable, and gets its own id when none is given", () => {
    const html = render(<Checkbox checked={false} label="Bread" />);
    const buttonId = /<button[^>]* id="([^"]+)"/.exec(html)?.[1];
    expect(buttonId).toBeTruthy();
    expect(html).toContain(`<label for="${buttonId}"`);
    expect(html).toMatch(/<label[^>]*class="[^"]*cursor-pointer/);
  });

  it("AC-3.6 the box shows a pointer too, like its label", () => {
    const html = render(<Checkbox checked={false} label="Bread" />);
    expect(html).toMatch(/<button[^>]*class="[^"]*cursor-pointer/);
  });

  it("shows unchecked and checked states; checked uses the house accent colour", () => {
    const unchecked = render(<Checkbox checked={false} label="Milk" />);
    expect(unchecked).toContain('aria-checked="false"');
    expect(unchecked).not.toContain("bg-accent");
    const checked = render(<Checkbox checked label="Milk" />);
    expect(checked).toContain('aria-checked="true"');
    expect(checked).toContain("border-accent bg-accent text-accent-foreground");
  });

  it("AC-3.6 the tap area is at least 44 × 44: 44 for md, 56 for the large shopping size", () => {
    expect(render(<Checkbox checked={false} label="Milk" />)).toContain("size-11");
    const large = render(<Checkbox checked={false} label="Milk" size="lg" />);
    expect(large).toContain("size-14");
    expect(large).toContain("text-subtitle");
  });

  it("005 AC-2.1 the large checkbox is at least 44 by 44, with the same name and role", () => {
    const large = render(<Checkbox checked={false} label="Milk" size="lg" id="milk" />);
    // size-14 is 56 × 56 px, the whole button.
    expect(large).toMatch(/<button[^>]*role="checkbox"[^>]*class="[^"]*size-14/);
    expect(large).toContain('<label for="milk"');
  });

  it("is disabled for real, not only greyed out", () => {
    const html = render(<Checkbox checked={false} label="Milk" disabled />);
    expect(html).toMatch(/<button[^>]* disabled=""/);
    expect(html).toContain("opacity-50");
    expect(html).toContain("cursor-not-allowed");
  });

  it("works in forms: with a name, a checked box is sent as 'on'", () => {
    const html = render(<Checkbox checked label="Milk" name="milk" />);
    expect(html).toMatch(/<input type="checkbox"[^>]* name="milk" checked=""/);
  });

  it("FR-010 uses only start and end, never left or right", () => {
    const html = render(<Checkbox checked label="Milk" size="lg" />);
    expect(html).not.toMatch(/\b(ml|mr|pl|pr|left|right)-/);
    expect(html).toContain("-ms-3.5");
  });
});

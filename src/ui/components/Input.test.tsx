import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Input } from "./Input";

/** The id given to the <input>, and the attributes on it. */
function inputTag(html: string): string {
  return /<input [^>]*>/.exec(html)?.[0] ?? "";
}

describe("Input", () => {
  it("AC-3.6 the label names the field", () => {
    const html = renderToStaticMarkup(<Input label="שם" id="name" />);
    expect(html).toContain('<label for="name"');
    expect(inputTag(html)).toContain('id="name"');
  });

  it("AC-3.6 the hint and the error are announced with the field, and an error marks it invalid", () => {
    const html = renderToStaticMarkup(
      <Input label="Email" id="email" hint="We never share it" error="Enter an email address" />,
    );
    const input = inputTag(html);
    expect(input).toContain('aria-describedby="email-hint email-error"');
    expect(input).toContain('aria-invalid="true"');
    expect(html).toContain('<p id="email-hint"');
    expect(html).toMatch(
      /<p id="email-error" class="[^"]*text-danger[^"]*">Enter an email address</,
    );
    expect(html).toContain("border-danger");
  });

  it("without hint or error has no description and isn't invalid", () => {
    const input = inputTag(renderToStaticMarkup(<Input label="Name" />));
    expect(input).not.toContain("aria-describedby");
    expect(input).not.toContain("aria-invalid");
  });

  it("generates matching ids when none is given", () => {
    const html = renderToStaticMarkup(<Input label="Name" error="Required" />);
    const id = /<label for="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(inputTag(html)).toContain(`id="${id}"`);
    expect(inputTag(html)).toContain(`aria-describedby="${id}-error"`);
  });

  it("supports type, disabled and start/end adornments inside the box", () => {
    const html = renderToStaticMarkup(
      <Input label="Amount" type="number" disabled startAdornment="₪" endAdornment="kg" />,
    );
    expect(inputTag(html)).toContain('type="number"');
    expect(inputTag(html)).toContain('disabled=""');
    expect(html.indexOf("₪")).toBeLessThan(html.indexOf("<input"));
    expect(html.indexOf("kg")).toBeGreaterThan(html.indexOf("<input"));
  });

  it("AC-3.6 the field box is at least 44px tall", () => {
    expect(renderToStaticMarkup(<Input label="Name" />)).toContain("min-h-12");
  });
});

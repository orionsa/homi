import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Select } from "./Select";

const options = [
  { value: "", label: "None" },
  { value: "cash", label: "Cash" },
];

describe("Select", () => {
  it("is labelled, and its choices are in order", () => {
    const html = renderToStaticMarkup(
      <Select label="Payment method" id="method" name="method" options={options} />,
    );
    expect(html).toContain('<label for="method"');
    expect(html).toContain('<select name="method" id="method"');
    expect(html.indexOf(">None<")).toBeLessThan(html.indexOf(">Cash<"));
  });

  it("announces its hint and error with the field", () => {
    const html = renderToStaticMarkup(
      <Select
        label="Paid by"
        id="payer"
        options={options}
        hint="Who paid"
        error="Choose someone"
      />,
    );
    expect(html).toContain('aria-describedby="payer-hint payer-error"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("Choose someone");
  });
});

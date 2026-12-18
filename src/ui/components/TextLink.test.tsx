import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TextLink } from "./TextLink";

describe("TextLink", () => {
  it("is a link at least 44 px tall in both variants", () => {
    for (const variant of ["inline", "row"] as const) {
      const html = renderToStaticMarkup(
        <TextLink href="/money" variant={variant}>
          Food out
        </TextLink>,
      );
      expect(html, variant).toContain('href="/money"');
      expect(html, variant).toContain("min-h-11");
      expect(html, variant).toContain("Food out");
    }
  });

  it("draws the row variant as a bordered card", () => {
    const html = renderToStaticMarkup(
      <TextLink href="/" variant="row">
        x
      </TextLink>,
    );
    expect(html).toContain("border-border");
  });
});

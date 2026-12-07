import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Card } from "./Card";

describe("Card", () => {
  it("renders a static card with each padding", () => {
    const expected = { sm: "p-3", md: "p-4", lg: "p-6" } as const;
    for (const padding of ["sm", "md", "lg"] as const) {
      const html = renderToStaticMarkup(<Card padding={padding}>x</Card>);
      expect(html).toMatch(/^<div /);
      expect(html).toContain(expected[padding]);
      expect(html).toContain("bg-card");
    }
  });

  it("renders as the given element", () => {
    expect(renderToStaticMarkup(<Card as="li">x</Card>)).toMatch(/^<li /);
  });

  it("a section named by its heading is a region for screen readers", () => {
    const html = renderToStaticMarkup(
      <Card as="section" labelledBy="title">
        <h2 id="title">Delete house</h2>
      </Card>,
    );
    expect(html).toMatch(/^<section [^>]*aria-labelledby="title"/);
  });

  it("AC-3.6 with onPress it is one button, named by its content, at least 44px tall", () => {
    const html = renderToStaticMarkup(<Card onPress={() => {}}>Buy milk</Card>);
    expect(html).toMatch(/^<button /);
    expect(html).toContain('type="button"');
    expect(html).toContain("min-h-11");
    expect(html).toContain("text-start");
    expect(html).toContain(">Buy milk<");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RowList } from "./RowList";

describe("RowList", () => {
  it("012 AC-4.2 has a line between rows in today's design and space in the new look", () => {
    const html = renderToStaticMarkup(
      <RowList label="Rows">
        <li>One</li>
        <li>Two</li>
      </RowList>,
    );
    expect(html).toMatch(/^<ul aria-label="Rows"/);
    expect(html).toContain(" divide-y divide-border");
    expect(html).toContain("look:divide-y-0");
    expect(html).toContain("look:gap-3");
    expect(html.match(/<li>/g)).toHaveLength(2);
  });

  it("can have no lines in either design, or be an ordered list named by a heading", () => {
    const html = renderToStaticMarkup(
      <RowList lines={false} as="ol" labelledBy="heading">
        <li>One</li>
      </RowList>,
    );
    expect(html).toMatch(/^<ol aria-labelledby="heading"/);
    expect(html).not.toContain("divide");
  });
});

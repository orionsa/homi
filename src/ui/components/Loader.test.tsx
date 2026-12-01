import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { homiMark } from "../brand";
import { Loader } from "./Loader";

describe("Loader", () => {
  it("is announced by its label", () => {
    const html = renderToStaticMarkup(<Loader label="בטעינה…" />);
    expect(html).toContain('role="status"');
    expect(html).toContain('<span class="sr-only">בטעינה…</span>');
    expect(html).toContain('aria-hidden="true"'); // the drawing itself is decorative
  });

  it("requires a label (type check)", () => {
    // @ts-expect-error -- a Loader without a label must not compile.
    const html = renderToStaticMarkup(<Loader />);
    expect(html).toContain('role="status"');
  });

  it("draws the Homi mark in the accent colour", () => {
    const html = renderToStaticMarkup(<Loader label="Loading…" />);
    expect(html).toContain(`d="${homiMark.roof}"`);
    expect(html).toContain(`d="${homiMark.check}"`);
    expect(html).toContain("text-accent");
    expect(html).toContain('stroke="currentColor"');
  });

  it("moves only when the device allows motion", () => {
    const html = renderToStaticMarkup(<Loader label="Loading…" />);
    expect(html).toContain("motion-safe:animate-homi-roof");
    expect(html).toContain("motion-safe:animate-homi-check");
    expect(html).toContain("motion-reduce:animate-pulse");
  });
});

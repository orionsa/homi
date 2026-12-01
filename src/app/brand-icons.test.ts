import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// The test imports the file directly: "@/ui" would also load the fonts, which need Next.js.
import { homiMark } from "@/ui/brand";

// The Homi logo (docs/brand/, see docs/product/ui-ux.md "Brand"). These
// checks keep the copies from drifting apart: the browser-tab icon must be
// the master icon, every file must draw the same mark, the tile colour must
// be the default teal accent, and the mark must survive Android's round crop.

const brandFiles = [
  "docs/brand/homi-icon.svg",
  "docs/brand/homi-icon-inverted.svg",
  "docs/brand/homi-icon-maskable.svg",
  "docs/brand/homi-mark.svg",
];

function read(path: string): string {
  return readFileSync(path, "utf8");
}

function markPaths(svg: string): string[] {
  return [...svg.matchAll(/<path d="([^"]+)"/g)].map((match) => match[1] ?? "");
}

describe("Homi logo files", () => {
  it("the browser-tab icon is the master icon", () => {
    expect(read("src/app/icon.svg")).toBe(read("docs/brand/homi-icon.svg"));
  });

  it("every logo file draws the same mark", () => {
    const master = markPaths(read("docs/brand/homi-mark.svg"));
    expect(master).toHaveLength(2);
    for (const file of brandFiles) {
      expect(markPaths(read(file)), file).toEqual(master);
    }
  });

  it("the mark in the code (src/ui/brand.ts) is the logo's mark", () => {
    const svg = read("docs/brand/homi-mark.svg");
    expect(markPaths(svg)).toEqual([homiMark.roof, homiMark.check]);
    expect(svg).toContain(`stroke-width="${homiMark.strokeWidth}"`);
  });

  it("the icon tile is the default teal accent", () => {
    const tokens = read("src/ui/tokens.css");
    const teal = /\[data-palette="teal"\]\s*\{\s*--accent:\s*light-dark\((#[0-9a-f]{6}),/i.exec(
      tokens,
    )?.[1];
    expect(teal).toBeDefined();
    expect(read("docs/brand/homi-icon.svg")).toContain(`fill="${teal}"`);
    expect(read("docs/brand/homi-icon-maskable.svg")).toContain(`fill="${teal}"`);
    expect(read("docs/brand/homi-icon-inverted.svg")).toContain(`stroke="${teal}"`);
  });

  it("the mark stays inside the maskable safe zone", () => {
    // Android may crop the icon to a circle covering 80% of it (radius 40 in
    // our 100 × 100 drawing). Every line end and corner, plus half the line
    // width, must stay inside that circle.
    const svg = read("docs/brand/homi-icon-maskable.svg");
    const strokeWidth = Number(/stroke-width="(\d+(?:\.\d+)?)"/.exec(svg)?.[1]);
    expect(strokeWidth).toBeGreaterThan(0);
    const points = markPaths(svg).flatMap((d) =>
      [...d.matchAll(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g)].map((match) => [
        Number(match[1]),
        Number(match[2]),
      ]),
    );
    expect(points.length).toBeGreaterThan(0);
    for (const [x = 0, y = 0] of points) {
      expect(Math.hypot(x - 50, y - 50) + strokeWidth / 2, `${x},${y}`).toBeLessThanOrEqual(40);
    }
  });
});

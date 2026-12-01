import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { memberColorBackground, memberColors } from "./member-colors";
import { palettes } from "./palettes";

/*
 * Readability check for every colour in src/ui/tokens.css (spec 001, FR-014–
 * FR-016). Reads the stylesheet itself, so the colours are checked exactly as
 * the app uses them, in light and in dark.
 *
 * WCAG AA: text needs a contrast ratio of at least 4.5:1 with its background;
 * outlines of form fields need 3:1 (non-text contrast).
 */

const TEXT = 4.5;
const NON_TEXT = 3;
const MODES = ["light", "dark"] as const;
type Mode = (typeof MODES)[number];

const css = readFileSync(fileURLToPath(new URL("./tokens.css", import.meta.url)), "utf8");
const globalsCss = readFileSync(
  fileURLToPath(new URL("../app/globals.css", import.meta.url)),
  "utf8",
);

// --- Reading tokens.css ------------------------------------------------------

/** Each `selector { … }` block's custom properties. tokens.css has no nesting. */
function blocks(source: string): { selectors: string[]; vars: Map<string, string> }[] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selectors: (match[1] ?? "").split(",").map((s) => s.trim()),
    vars: new Map(
      [...(match[2] ?? "").matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [
        m[1] ?? "",
        (m[2] ?? "").trim(),
      ]),
    ),
  }));
}

const allBlocks = blocks(css);
const rootVars = new Map(
  allBlocks.filter((b) => b.selectors.includes(":root")).flatMap((b) => [...b.vars]),
);
const paletteVars = new Map<string, Map<string, string>>();
for (const block of allBlocks) {
  for (const selector of block.selectors) {
    const id = /^\[data-palette="([\w-]+)"\]$/.exec(selector)?.[1];
    if (id) paletteVars.set(id, block.vars);
  }
}

/** A token's colour in one mode, following light-dark() and var() to a hex value. */
function colour(name: string, mode: Mode, palette = "teal"): string {
  const value = paletteVars.get(palette)?.get(name) ?? rootVars.get(name);
  if (value === undefined) throw new Error(`${name} is not defined in tokens.css`);
  return resolve(value, mode, palette);
}

function resolve(value: string, mode: Mode, palette: string): string {
  const lightDark = /^light-dark\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/.exec(value);
  if (lightDark)
    return resolve((mode === "light" ? lightDark[1] : lightDark[2]) ?? "", mode, palette);
  const reference = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value);
  if (reference) return colour(reference[1] ?? "", mode, palette);
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  throw new Error(`Can't read the colour "${value}" (use #rrggbb, light-dark() or var())`);
}

// --- WCAG contrast -----------------------------------------------------------

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** Every failing pair, described, so a failure message says what to fix. */
function failures(
  pairs: { text: string; on: string; palette?: string }[],
  minimum: number,
): string[] {
  const problems: string[] = [];
  for (const mode of MODES) {
    for (const { text, on, palette } of pairs) {
      const ratio = contrast(colour(text, mode, palette), colour(on, mode, palette));
      if (ratio < minimum) {
        const where = palette ? ` (palette ${palette})` : "";
        problems.push(
          `${mode}${where}: ${text} on ${on} is ${ratio.toFixed(2)}:1, needs ${minimum}:1`,
        );
      }
    }
  }
  return problems;
}

// --- Tests -------------------------------------------------------------------

describe("contrast formula", () => {
  it("matches WCAG's reference values", () => {
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrast("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
    expect(contrast("#777777", "#ffffff")).toBeLessThan(4.5);
  });
});

describe("palettes and member colours meet AA contrast in light and dark", () => {
  const surfaces = ["--background", "--card", "--muted"];

  it("FR-014 text colours are readable on every surface", () => {
    const textColours = [
      "--foreground",
      "--muted-foreground",
      "--danger",
      "--success",
      "--warning",
      "--info",
    ];
    const pairs = textColours.flatMap((text) => surfaces.map((on) => ({ text, on })));
    pairs.push({ text: "--card-foreground", on: "--card" });
    expect(failures(pairs, TEXT)).toEqual([]);
  });

  it("FR-014 text on status colours is readable", () => {
    const pairs = ["success", "warning", "danger", "info"].map((status) => ({
      text: `--${status}-foreground`,
      on: `--${status}`,
    }));
    expect(failures(pairs, TEXT)).toEqual([]);
  });

  it("FR-014 form field outlines are visible on the page", () => {
    const pairs = ["--background", "--card"].map((on) => ({ text: "--input", on }));
    expect(failures(pairs, NON_TEXT)).toEqual([]);
  });

  it("FR-015 every accent palette is readable: text on the accent, and accent text on every surface", () => {
    const pairs = palettes.flatMap((palette) => [
      { text: "--accent-foreground", on: "--accent", palette },
      ...surfaces.map((on) => ({ text: "--accent", on, palette })),
    ]);
    expect(failures(pairs, TEXT)).toEqual([]);
  });

  it("FR-016 white initials are readable on every member colour", () => {
    const pairs = memberColors.map((n) => ({ text: "--member-foreground", on: `--member-${n}` }));
    expect(colour("--member-foreground", "light")).toBe("#ffffff");
    expect(colour("--member-foreground", "dark")).toBe("#ffffff");
    expect(failures(pairs, TEXT)).toEqual([]);
  });
});

describe("tokens match the code", () => {
  it("FR-015 tokens.css has exactly the palettes in palettes.ts", () => {
    expect([...paletteVars.keys()].sort()).toEqual([...palettes].sort());
    for (const [id, vars] of paletteVars) {
      expect([...vars.keys()].sort(), id).toEqual(["--accent", "--accent-foreground"]);
    }
  });

  it("FR-016 tokens.css has exactly the 12 member colours, all different", () => {
    const defined = [...rootVars.keys()].filter((name) => /^--member-\d+$/.test(name));
    expect(defined).toEqual(memberColors.map((n) => `--member-${n}`));
    const values = memberColors.map((n) => colour(`--member-${n}`, "light"));
    expect(new Set(values).size).toBe(12);
    expect(Object.keys(memberColorBackground).map(Number)).toEqual([...memberColors]);
  });

  it("FR-014 every token that Tailwind classes point to exists", () => {
    // Set by next/font on <html> (src/ui/fonts.ts), or defined in globals.css itself.
    const definedElsewhere = new Set([
      "--font-latin",
      "--font-hebrew",
      ...[...globalsCss.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1] ?? ""),
    ]);
    const referenced = [...globalsCss.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1] ?? "");
    const missing = referenced.filter((name) => !definedElsewhere.has(name) && !rootVars.has(name));
    expect(missing).toEqual([]);
  });
});

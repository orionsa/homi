import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { htmlThemeAttributes, parseTheme, themeBackgrounds, themeColors, themes } from "./theme";

describe("theme", () => {
  it("FR-012 has exactly the three stored values: system, light, dark", () => {
    expect([...themes]).toEqual(["system", "light", "dark"]);
  });

  it("FR-012 puts the theme on <html> as a class: system follows the device, light and dark force it", () => {
    expect(htmlThemeAttributes("system").className).toBe("system");
    expect(htmlThemeAttributes("light").className).toBe("light");
    expect(htmlThemeAttributes("dark").className).toBe("dark");
  });

  it("follows the device and uses the teal palette when nothing is chosen", () => {
    expect(htmlThemeAttributes()).toEqual({ className: "system", "data-palette": "teal" });
  });

  it("FR-015 puts the house palette on <html>", () => {
    expect(htmlThemeAttributes("dark", "rose")).toEqual({
      className: "dark",
      "data-palette": "rose",
    });
  });

  it("falls back safely on unknown stored values", () => {
    for (const bad of ["", "Dark", "auto", null, undefined, 3]) {
      expect(parseTheme(bad), String(bad)).toBe("system");
    }
    expect(htmlThemeAttributes("light", "purple")["data-palette"]).toBe("teal");
  });

  it("AC-4.3 the loading and bar colours are the page background in each mode", () => {
    const tokens = readFileSync("src/ui/tokens.css", "utf8");
    const background = /--background:\s*light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/i.exec(
      tokens,
    );
    expect(background?.slice(1)).toEqual([themeBackgrounds.light, themeBackgrounds.dark]);
  });

  it("AC-4.3 the bar colour follows the member's theme, or the device's mode", () => {
    expect(themeColors("light")).toEqual([{ color: "#ffffff" }]);
    expect(themeColors("dark")).toEqual([{ color: "#0f1115" }]);
    expect(themeColors("system")).toEqual([
      { media: "(prefers-color-scheme: light)", color: "#ffffff" },
      { media: "(prefers-color-scheme: dark)", color: "#0f1115" },
    ]);
    expect(themeColors(undefined)).toEqual(themeColors("system"));
  });
});

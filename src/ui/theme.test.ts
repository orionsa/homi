import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { defaultLook, isLook, looks, parseLook } from "./looks";
import {
  htmlDesignAttributes,
  htmlThemeAttributes,
  lookBackgrounds,
  parseTheme,
  themeBackgrounds,
  themeColors,
  themes,
} from "./theme";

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

describe("looks (spec 012)", () => {
  it("there are two, and anything unknown is Ocean", () => {
    expect([...looks]).toEqual(["ocean", "night"]);
    expect(defaultLook).toBe("ocean");
    for (const bad of ["", "Night", "teal", null, undefined, 3]) {
      expect(isLook(bad), String(bad)).toBe(false);
      expect(parseLook(bad), String(bad)).toBe("ocean");
    }
    expect(parseLook("night")).toBe("night");
  });

  it("<html> has data-look only for a look, and data-palette only for today's design", () => {
    expect(htmlDesignAttributes("dark", { kind: "look", look: "night" })).toEqual({
      className: "dark",
      "data-look": "night",
    });
    expect(htmlDesignAttributes("light", { kind: "current", palette: "rose" })).toEqual({
      className: "light",
      "data-palette": "rose",
    });
  });

  it("the bar colour is the look's own page background", () => {
    const tokens = readFileSync("src/ui/tokens.css", "utf8");
    for (const look of looks) {
      const block = tokens.slice(tokens.indexOf(`[data-look="${look}"] {`));
      const background = /--background:\s*light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/.exec(
        block,
      );
      expect(background?.slice(1), look).toEqual([
        lookBackgrounds[look].light,
        lookBackgrounds[look].dark,
      ]);
      expect(themeColors("dark", { kind: "look", look })).toEqual([
        { color: lookBackgrounds[look].dark },
      ]);
    }
    expect(themeColors("light", { kind: "current", palette: "rose" })).toEqual([
      { color: themeBackgrounds.light },
    ]);
  });
});

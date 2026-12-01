import { describe, expect, it } from "vitest";

import { htmlThemeAttributes, parseTheme, themes } from "./theme";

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
});

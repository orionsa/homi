import { describe, expect, it } from "vitest";

import { directionOf, localeFromAcceptLanguage, parseAcceptLanguage, pickLocale } from "./locale";

describe("localeFromAcceptLanguage", () => {
  it("AC-1.3 a browser preferring English gets English, left-to-right", () => {
    for (const header of ["en", "en-US", "en-GB,en;q=0.9", "en-US,en;q=0.9,he;q=0.8"]) {
      const locale = localeFromAcceptLanguage(header);
      expect(locale, header).toBe("en");
      expect(directionOf(locale)).toBe("ltr");
    }
  });

  it("AC-1.3 a browser preferring Hebrew gets Hebrew, right-to-left", () => {
    for (const header of ["he", "he-IL", "he-IL,he;q=0.9,en;q=0.8", "iw"]) {
      const locale = localeFromAcceptLanguage(header);
      expect(locale, header).toBe("he");
      expect(directionOf(locale)).toBe("rtl");
    }
  });

  it("AC-1.3 no header, an empty one or only unsupported languages gives Hebrew", () => {
    for (const header of [undefined, null, "", "*", "fr-FR", "ar,ru;q=0.5"]) {
      expect(localeFromAcceptLanguage(header), String(header)).toBe("he");
    }
  });

  it("uses quality values, not header order", () => {
    expect(localeFromAcceptLanguage("he;q=0.5,en;q=0.9")).toBe("en");
    expect(localeFromAcceptLanguage("en;q=0.2,he")).toBe("he");
  });

  it("skips unsupported languages to the first supported one", () => {
    expect(localeFromAcceptLanguage("fr-FR,fr;q=0.9,en;q=0.8")).toBe("en");
  });

  it("treats q=0 as not acceptable", () => {
    expect(localeFromAcceptLanguage("en;q=0")).toBe("he");
    expect(localeFromAcceptLanguage("he;q=0,en;q=0.1")).toBe("en");
  });
});

describe("parseAcceptLanguage", () => {
  it("orders by quality, keeping header order for ties, and ignores junk", () => {
    expect(parseAcceptLanguage(" fr ;q=0.5, en-US , he;q=0.5 ,*;q=0.1, ;q=1, de;q=abc")).toEqual([
      "en-US",
      "fr",
      "he",
    ]);
  });
});

describe("pickLocale", () => {
  it("works on a browser's language list (navigator.languages)", () => {
    expect(pickLocale(["en-US", "he"])).toBe("en");
    expect(pickLocale(["HE-il"])).toBe("he");
    expect(pickLocale([])).toBe("he");
  });
});

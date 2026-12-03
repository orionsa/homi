import { describe, expect, it } from "vitest";

import { defaultLocale, directionOf, pickLocale } from "./locale";

describe("languages", () => {
  it("AC-1.3 Hebrew is the default, right-to-left; English is left-to-right", () => {
    expect(defaultLocale).toBe("he");
    expect(directionOf("he")).toBe("rtl");
    expect(directionOf("en")).toBe("ltr");
  });
});

describe("pickLocale", () => {
  it("works on a browser's language list (navigator.languages)", () => {
    expect(pickLocale(["en-US", "he"])).toBe("en");
    expect(pickLocale(["HE-il"])).toBe("he");
    expect(pickLocale([])).toBe("he");
  });
});

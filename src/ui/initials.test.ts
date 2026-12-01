import { describe, expect, it } from "vitest";

import { initials } from "./initials";

describe("initials", () => {
  it("AC-3.7 takes the first letters of the first and last words, in Hebrew and English", () => {
    expect(initials("דנה כהן")).toBe("דכ");
    expect(initials("Sam Lee")).toBe("SL");
    expect(initials("sam van der lee")).toBe("SL");
    expect(initials("  יוסי   בן   דוד ")).toBe("יד");
  });

  it("gives one letter for a one-word name and nothing for an empty one", () => {
    expect(initials("Noa")).toBe("N");
    expect(initials("אבא")).toBe("א");
    expect(initials("   ")).toBe("");
  });

  it("keeps whole characters (accents, emoji)", () => {
    expect(initials("Émile Zola")).toBe("ÉZ");
    expect(initials("👩‍👧 Family")).toBe("👩‍👧F");
  });
});

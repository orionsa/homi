import { describe, expect, it } from "vitest";

import { HOUSE_EMOJIS, isSingleEmoji } from "./emoji";

describe("isSingleEmoji", () => {
  it("accepts one emoji, including ones made of several characters", () => {
    for (const emoji of ["🏠", "🏘️", "👨‍👩‍👧‍👦", "🇮🇱", "👍🏽", "❤️"]) {
      expect(isSingleEmoji(emoji), emoji).toBe(true);
    }
  });

  it("refuses text, two emojis, spaces around it, and nothing", () => {
    for (const text of ["", "a", "בית", "🏠🏡", " 🏠", "🏠 ", "1", "#"]) {
      expect(isSingleEmoji(text), JSON.stringify(text)).toBe(false);
    }
  });

  it("offers 24 suggestions, each a single emoji", () => {
    expect(HOUSE_EMOJIS).toHaveLength(24);
    expect(new Set(HOUSE_EMOJIS).size).toBe(24);
    for (const emoji of HOUSE_EMOJIS) expect(isSingleEmoji(emoji), emoji).toBe(true);
  });
});

import { describe, expect, it } from "vitest";

import { isTyped, listName } from "./list-name";

const words = { supermarket: "Supermarket", quickList: (date: string) => `Quick list · ${date}` };
const createdAt = new Date("2026-12-12T22:30:00Z"); // 13/12 in Israel

describe("a list's name as shown", () => {
  it("005 AC-3.5 a renamed Supermarket shows its new name, an empty one the translated name", () => {
    expect(listName({ isMain: true, name: null, createdAt }, words, "Asia/Jerusalem")).toBe(
      "Supermarket",
    );
    const renamed = { isMain: true, name: "Weekly shop", createdAt };
    expect(listName(renamed, words, "Asia/Jerusalem")).toBe("Weekly shop");
    expect(isTyped(renamed)).toBe(true);
    expect(isTyped({ name: null })).toBe(false);
  });

  it("005 AC-4.1 an unnamed quick list shows Quick list and its day in the house's time zone", () => {
    expect(listName({ isMain: false, name: null, createdAt }, words, "Asia/Jerusalem")).toBe(
      "Quick list · 13/12/2026",
    );
  });
});

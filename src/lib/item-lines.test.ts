import { describe, expect, it } from "vitest";

import { itemLines, readLine } from "./item-lines";

describe("reading a shopping list (spec 014)", () => {
  it("014 AC-1.4 a number at either end of a line is the quantity", () => {
    const read: [line: string, name: string, quantity: string | null][] = [
      // The owner's example list.
      ["milk", "milk", null],
      ["eggs", "eggs", null],
      ["tomato", "tomato", null],
      ["toilet paper", "toilet paper", null],
      ["2 pita bread", "pita bread", "2"],
      ["lettuce 2", "lettuce", "2"],
      // Both ends: the last one.
      ["7 up 2", "7 up", "2"],
      ["2 3", "2", "3"],
      // Hebrew, in reading order.
      ["2 פיתות", "פיתות", "2"],
      ["חסה 2", "חסה", "2"],
      // 1 to 999, whole.
      ["999 nails", "nails", "999"],
      ["1000 nails", "1000 nails", null],
      ["0 milk", "0 milk", null],
      ["milk 007", "milk 007", null],
      ["1.5 milk", "1.5 milk", null],
      ["milk 3%", "milk 3%", null],
      ["x2 milk", "x2 milk", null],
      // Only a number.
      ["2", "2", null],
      // Other words aren't special.
      ["2 packs of rice", "packs of rice", "2"],
    ];
    for (const [line, name, quantity] of read) {
      expect(readLine(line), line).toEqual({ name, quantity });
    }
  });

  it("014 AC-1.4 a weight or volume stays in the name", () => {
    for (const line of [
      "1 kg tomatoes",
      "1 KG tomatoes",
      "500 gr. cheese",
      "2 liters milk",
      '1 ק"ג עגבניות',
      "1 ק״ג עגבניות",
      "1 ק”ג עגבניות",
      "1 קג עגבניות",
      "500 גרם גבינה",
      "500 ג׳ גבינה",
      "250 מ״ל שמנת",
      "2 ליטר חלב",
      "tomatoes 1 kg",
    ]) {
      expect(readLine(line), line).toEqual({ name: line, quantity: null });
    }
    // A number at the end still counts, and a word that only starts like one.
    expect(readLine("1 kg tomatoes 2")).toEqual({ name: "1 kg tomatoes", quantity: "2" });
    expect(readLine("2 ג׳ינג׳ר")).toEqual({ name: "ג׳ינג׳ר", quantity: "2" });
    expect(readLine("2 lettuce")).toEqual({ name: "lettuce", quantity: "2" });
  });

  it("014 AC-1.2 only lines that hold something count, whatever ends them", () => {
    expect(itemLines("milk\r\neggs\n\n   \n  brown \t rice \r\u2028pita\n")).toEqual([
      "milk",
      "eggs",
      "brown rice",
      "pita",
    ]);
    expect(itemLines("")).toEqual([]);
    expect(itemLines(" \n \n")).toEqual([]);
  });

  it("invisible direction marks from a messaging app are dropped", () => {
    expect(itemLines("\u200f2 פיתות\u200e\n\u2068milk\u2069")).toEqual(["2 פיתות", "milk"]);
  });
});

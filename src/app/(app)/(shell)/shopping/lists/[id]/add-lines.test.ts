import { describe, expect, it } from "vitest";

import { completeLine, linesLeft, quantityBeside, shortened } from "./add-lines";

describe("the add field's text (spec 014)", () => {
  it("014 AC-1.7 a suggestion completes its line and keeps the quantity", () => {
    expect(completeLine("rice\n2 pi\neggs", 1, "Pita bread")).toBe("rice\nPita bread 2\neggs");
    expect(completeLine("rice\npi 3", 1, "Pita bread")).toBe("rice\nPita bread 3");
    expect(completeLine("rice\npi", 1, "Pita bread")).toBe("rice\nPita bread");
    expect(completeLine("rice\n2 up", 1, "7 up")).toBe("rice\n7 up 2");
  });

  it("014 AC-1.5 a number that's part of the suggestion picked isn't a quantity", () => {
    expect(quantityBeside("7 up", "7 Up")).toBeNull();
    expect(quantityBeside("2 pita", "2 pita bread")).toBeNull();
    expect(quantityBeside("2 up", "7 up")).toBe("2");
    expect(quantityBeside(" 3  yog", "Yoghurt")).toBe("3");
    expect(quantityBeside("yog", "Yoghurt")).toBeNull();
    expect(completeLine("rice\n7 up", 1, "7 up")).toBe("rice\n7 up");
  });

  it("014 AC-3.5 only what was saved leaves the field", () => {
    expect(linesLeft("milk\neggs", "milk\neggs")).toBe("");
    // Typed meanwhile: a new line, and a change to one that was sent.
    expect(linesLeft("milk\neggs\nrice", "milk\neggs")).toBe("rice");
    expect(linesLeft("milk 2\neggs", "milk\neggs")).toBe("milk 2");
    // A line typed twice, sent once.
    expect(linesLeft("milk\nmilk", "milk")).toBe("milk");
  });

  it("014 AC-3.4 a line too long is shown by its start", () => {
    expect(shortened("short")).toBe("short");
    expect(shortened("x".repeat(500))).toBe(`${"x".repeat(40)}…`);
  });
});

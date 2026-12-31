import { describe, expect, it } from "vitest";

import {
  addItemsSchema,
  groupKeySchema,
  itemNameSchema,
  listNameSchema,
  noteSchema,
  quantitySchema,
  quickListNameSchema,
} from "./schemas";

describe("shopping input checks (data-model.md)", () => {
  it("names are normalised and kept within their limits", () => {
    expect(itemNameSchema.parse("  Oat   milk ")).toBe("Oat milk");
    expect(itemNameSchema.parse("x".repeat(60))).toHaveLength(60);
    expect(() => itemNameSchema.parse("x".repeat(61))).toThrow();
    expect(() => itemNameSchema.parse("   ")).toThrow();
    expect(listNameSchema.parse("Pharmacy")).toBe("Pharmacy");
    expect(() => listNameSchema.parse("x".repeat(41))).toThrow();
    expect(() => listNameSchema.parse("")).toThrow();
  });

  it("a quick list's name is optional", () => {
    expect(quickListNameSchema.parse("  ")).toBeNull();
    expect(quickListNameSchema.parse(" Eggs and  milk ")).toBe("Eggs and milk");
    expect(() => quickListNameSchema.parse("x".repeat(41))).toThrow();
  });

  it("quantity and note are trimmed, empty means none, within 20 and 100 characters", () => {
    expect(quantitySchema.parse(" 1 kg ")).toBe("1 kg");
    expect(quantitySchema.parse("")).toBeNull();
    expect(quantitySchema.parse("2".repeat(20))).toHaveLength(20);
    expect(() => quantitySchema.parse("2".repeat(21))).toThrow();
    expect(noteSchema.parse("The blue one")).toBe("The blue one");
    expect(noteSchema.parse("   ")).toBeNull();
    expect(() => noteSchema.parse("n".repeat(101))).toThrow();
  });

  it("a list to add is lines of text and a trip", () => {
    const tripId = "4b1c1f0e-6a55-4d0e-9d6b-0f6f0a3f2f11";
    expect(addItemsSchema.parse({ tripId, lines: ["milk", ""] }).lines).toEqual(["milk", ""]);
    expect(() => addItemsSchema.parse({ tripId, lines: "milk" })).toThrow();
    expect(() => addItemsSchema.parse({ tripId: "1", lines: [] })).toThrow();
  });

  it("a group is one of the 12", () => {
    expect(groupKeySchema.parse("dairy")).toBe("dairy");
    expect(() => groupKeySchema.parse("milk")).toThrow();
  });
});

import { describe, expect, it } from "vitest";

import {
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

  it("a group is one of the 12", () => {
    expect(groupKeySchema.parse("dairy")).toBe("dairy");
    expect(() => groupKeySchema.parse("milk")).toThrow();
  });
});

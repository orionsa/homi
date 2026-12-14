import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import he from "../../../messages/he.json";
import { GROUP_KEYS } from "./groups";
import { saveShoppingSetupSchema } from "./schemas";
import { SUGGESTED_ITEMS } from "./suggested-items";

// Spec 005, T019: the "Shopping" setup step's suggested items (AC-7.1; R9).

describe("the suggested items", () => {
  it("005 AC-7.1 every suggested item has a group and both translations", () => {
    // data-model.md's list: 46 items.
    expect(SUGGESTED_ITEMS).toHaveLength(46);
    const keys = SUGGESTED_ITEMS.map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const item of SUGGESTED_ITEMS) {
      expect(GROUP_KEYS, item.key).toContain(item.group);
      expect(item.group, item.key).not.toBe("other");
      for (const messages of [en, he]) {
        const name = (messages.setup.shopping.items as Record<string, string>)[item.key];
        expect(name?.trim(), item.key).toBeTruthy();
        // Each name fits an item name (60 characters).
        expect(name!.length, item.key).toBeLessThanOrEqual(60);
      }
    }
    // Only these keys are translated: no leftovers.
    expect(Object.keys(en.setup.shopping.items).sort()).toEqual([...keys].sort());
    expect(Object.keys(he.setup.shopping.items).sort()).toEqual([...keys].sort());
    // Within a group, the names differ in each language (one regular item each).
    for (const messages of [en, he]) {
      const names = Object.values(messages.setup.shopping.items).map((name) => name.toLowerCase());
      expect(new Set(names).size).toBe(names.length);
    }
    // Bamba and Biscuits are "not a must" (data-model.md).
    expect(
      SUGGESTED_ITEMS.filter((item) => "isNotMust" in item && item.isNotMust).map((i) => i.key),
    ).toEqual(["bamba", "biscuits"]);
  });

  it("accepts the step's items and refuses a bad group or too many", () => {
    expect(
      saveShoppingSetupSchema.parse({ items: [{ name: " Milk ", group: "dairy", quantity: "" }] }),
    ).toEqual({ items: [{ name: "Milk", group: "dairy", quantity: null, isNotMust: false }] });
    expect(() =>
      saveShoppingSetupSchema.parse({ items: [{ name: "Milk", group: "candy" }] }),
    ).toThrow();
    expect(() =>
      saveShoppingSetupSchema.parse({
        items: Array.from({ length: 201 }, (_, i) => ({ name: `Item ${i}`, group: "other" })),
      }),
    ).toThrow();
  });
});

import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import he from "../../../messages/he.json";

import { DEFAULT_GROUP, GROUP_KEYS, groupOrder, isGroupKey } from "./groups";

describe("item groups", () => {
  it("005 AC-3.3 groups come in the fixed order, each translated", () => {
    expect(GROUP_KEYS).toEqual([
      "produce",
      "dairy",
      "bakery",
      "meat_fish",
      "pantry",
      "frozen",
      "drinks",
      "snacks",
      "cleaning",
      "personal_care",
      "baby",
      "other",
    ]);
    expect(en.shoppingGroups.produce).toBe("Fruit and vegetables");
    expect(en.shoppingGroups.other).toBe("Other");
    for (const key of GROUP_KEYS) {
      expect(en.shoppingGroups[key], key).toBeTruthy();
      expect(he.shoppingGroups[key], key).toBeTruthy();
    }
    expect(Object.keys(en.shoppingGroups)).toEqual([...GROUP_KEYS]);
    expect(Object.keys(he.shoppingGroups)).toEqual([...GROUP_KEYS]);
  });

  it("sorts by the fixed order and knows its keys", () => {
    expect(groupOrder("produce")).toBe(0);
    expect(groupOrder("other")).toBe(11);
    expect(DEFAULT_GROUP).toBe("other");
    expect(isGroupKey("dairy")).toBe(true);
    expect(isGroupKey("milk")).toBe(false);
    expect(isGroupKey(undefined)).toBe(false);
  });
});

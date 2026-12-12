import { describe, expect, it } from "vitest";

import { nameKey, normalizeName } from "./names";

// tests/integration/shopping-lists.test.ts checks these names against the
// database's name_key, so the two rules can't drift.
const NAME_CASES: [typed: string, normalized: string, key: string][] = [
  ["Milk", "Milk", "milk"],
  ["  milk ", "milk", "milk"],
  ["MILK", "MILK", "milk"],
  ["Oat   milk", "Oat milk", "oat milk"],
  ["Oat\tmilk", "Oat milk", "oat milk"],
  ["חלב", "חלב", "חלב"],
  [" גבינה   צהובה ", "גבינה צהובה", "גבינה צהובה"],
  ["Coca-Cola 1.5L", "Coca-Cola 1.5L", "coca-cola 1.5l"],
  ["Crème fraîche", "Crème fraîche", "crème fraîche"],
];

describe("names", () => {
  it.each(NAME_CASES)("%j is stored as %j, matched as %j", (typed, normalized, key) => {
    expect(normalizeName(typed)).toBe(normalized);
    expect(nameKey(typed)).toBe(key);
  });
});

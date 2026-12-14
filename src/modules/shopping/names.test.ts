import { describe, expect, it } from "vitest";

import { nameKey, normalizeName } from "./names";

// tests/integration/shopping-lists.test.ts checks the same rule against the
// database (its own list of names, including unusual spaces).
const NAME_CASES: [typed: string, normalized: string, key: string][] = [
  ["Milk", "Milk", "milk"],
  ["  milk ", "milk", "milk"],
  ["MILK", "MILK", "milk"],
  ["Oat   milk", "Oat milk", "oat milk"],
  ["Oat\tmilk", "Oat milk", "oat milk"],
  ["Oat\u0085milk", "Oat milk", "oat milk"],
  ["\u001fOat\u00a0milk\u3000", "Oat milk", "oat milk"],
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

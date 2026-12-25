import { describe, expect, it, vi } from "vitest";

import { shoppingSummary } from "./shopping";

// "@/ui" would also load the fonts, which need Next.js.
vi.mock("@/ui", async () => await import("@/ui/components/SummaryBars"));

const bars = (items: number, inCart: number) => {
  const summary = shoppingSummary(items, inCart);
  return summary?.kind === "cart" ? summary.bars : null;
};

describe("shoppingSummary (contracts/summary-cards.md, A shopping list)", () => {
  it("012 AC-3.2 the number is the list's item count; in shopping mode it's the cart out of all", () => {
    for (const items of [1, 20, 21, 60]) {
      expect(shoppingSummary(items)).toEqual({ kind: "list", items });
      expect(shoppingSummary(items, 1)).toMatchObject({ kind: "cart", items, inCart: 1 });
    }
  });

  it("012 AC-3.2 a bar per item up to 20, then 20 shares", () => {
    expect(bars(1, 0)).toEqual({ of: 1, filled: 0, hatched: 0 });
    expect(bars(1, 1)).toEqual({ of: 1, filled: 1, hatched: 0 });
    expect(bars(20, 7)).toEqual({ of: 20, filled: 7, hatched: 0 });
    // Longer lists: the first tick shows, and only the last one fills the row.
    expect(bars(21, 1)).toEqual({ of: 20, filled: 1, hatched: 0 });
    expect(bars(21, 20)).toEqual({ of: 20, filled: 19, hatched: 0 });
    expect(bars(60, 0)).toEqual({ of: 20, filled: 0, hatched: 0 });
    expect(bars(60, 1)).toEqual({ of: 20, filled: 1, hatched: 0 });
    expect(bars(60, 30)).toEqual({ of: 20, filled: 10, hatched: 0 });
    expect(bars(60, 60)).toEqual({ of: 20, filled: 20, hatched: 0 });
  });

  it("012 AC-3.6 an empty list has no card", () => {
    expect(shoppingSummary(0)).toBeNull();
    expect(shoppingSummary(0, 0)).toBeNull();
  });
});

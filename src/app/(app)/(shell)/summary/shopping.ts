import { shareBars } from "@/ui";

/** At most this many bars: one per item up to it, then shares. */
export const MOST_ITEM_BARS = 20;

export type ShoppingSummary =
  | { kind: "list"; items: number }
  | {
      kind: "cart";
      items: number;
      inCart: number;
      bars: { of: number; filled: number; hatched: number };
    };

/**
 * A shopping list's summary card (spec 012, AC-3.2, AC-3.6; contracts/
 * summary-cards.md "A shopping list"): how many items are on the list, or in
 * shopping mode how many of them are in the cart, with a bar per item up to
 * 20 and 20 shares of a longer list. An empty list has no card.
 */
export function shoppingSummary(items: number, inCart?: number): ShoppingSummary | null {
  if (items === 0) return null;
  if (inCart === undefined) return { kind: "list", items };
  const bars =
    items <= MOST_ITEM_BARS
      ? { of: items, filled: inCart, hatched: 0 }
      : { of: MOST_ITEM_BARS, ...shareBars({ of: MOST_ITEM_BARS, value: inCart, max: items }) };
  return { kind: "cart", items, inCart, bars };
}

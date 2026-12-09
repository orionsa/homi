import { describe, expect, it } from "vitest";

import { MAX_AGOROT } from "@/lib/money";

import { refundShares } from "./refundShares";
import { splitOverMonths } from "./splitOverMonths";

const sum = (parts: number[]) => parts.reduce((total, part) => total + part, 0);

/** Every rule a set of shares must follow; throws with the case when one fails. */
function checkShares(monthAmounts: number[], refunded: number): void {
  const shares = refundShares(monthAmounts, refunded);
  const total = sum(monthAmounts);
  const label = `${JSON.stringify(monthAmounts)} refunded ${refunded}`;
  if (shares.length !== monthAmounts.length) throw new Error(`${label}: wrong length`);
  if (sum(shares) !== refunded) throw new Error(`${label}: shares add up to ${sum(shares)}`);
  shares.forEach((share, index) => {
    const amount = monthAmounts[index] ?? 0;
    if (!Number.isSafeInteger(share) || share < 0 || share > amount) {
      throw new Error(`${label}: month ${index} share ${share} of ${amount}`);
    }
    // Within one agora of the exact proportion.
    const exact = (refunded * amount) / total;
    if (Math.abs(share - exact) >= 1) throw new Error(`${label}: month ${index} far from ${exact}`);
  });
  if (refunded === total && shares.some((share, index) => share !== monthAmounts[index])) {
    throw new Error(`${label}: a full refund must refund every month fully`);
  }
}

describe("refundShares", () => {
  it("003 AC-5.3 refundShares: every refund total over small amounts and 1–12 months adds up and never passes a month's amount", () => {
    // Every expense from ₪0.01 to ₪2.00, split as splitting makes it, and
    // every possible refund total.
    for (let months = 1; months <= 12; months++) {
      for (let amount = 1; amount <= 200; amount++) {
        const monthAmounts = splitOverMonths(amount, months);
        for (let refunded = 0; refunded <= amount; refunded++) checkShares(monthAmounts, refunded);
      }
    }
  });

  it("003 AC-5.3 uneven month parts follow the same rules", () => {
    // Month parts that splitting wouldn't make (a real bill entered over
    // different months), from a fixed pseudo-random sequence.
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    for (let round = 0; round < 400; round++) {
      const months = (next() % 12) + 1;
      const monthAmounts = Array.from({ length: months }, () => next() % 50);
      const total = sum(monthAmounts);
      if (total === 0) continue;
      for (let refunded = 0; refunded <= total; refunded++) checkShares(monthAmounts, refunded);
    }
  });

  it("003 AC-5.3 a refund lowers the expense's one month fully", () => {
    expect(refundShares([300000], 300000)).toEqual([300000]);
    expect(refundShares([300000], 100000)).toEqual([100000]);
  });

  it("matches the worked examples", () => {
    expect(refundShares([100, 100, 100], 200)).toEqual([67, 67, 66]);
    expect(refundShares([45001, 45000], 3)).toEqual([2, 1]);
    // Where "all the leftover in the first month" would go below zero.
    expect(refundShares([1, 1, 1], 2)).toEqual([1, 1, 0]);
    // A month with nothing in it never takes a share.
    expect(refundShares([1, 0], 1)).toEqual([1, 0]);
  });

  it("stays exact at the largest amounts", () => {
    const monthAmounts = splitOverMonths(MAX_AGOROT, 12);
    for (const refunded of [1, 2, 11, MAX_AGOROT - 1, MAX_AGOROT, 123456789]) {
      checkShares(monthAmounts, refunded);
    }
    checkShares([MAX_AGOROT, MAX_AGOROT, 1], MAX_AGOROT);
  });

  it("refuses refunds over the expense, negative values and fractions", () => {
    expect(() => refundShares([100, 100], 201)).toThrow(RangeError);
    expect(() => refundShares([100, 100], -1)).toThrow(RangeError);
    expect(() => refundShares([100.5, 100], 1)).toThrow(RangeError);
    expect(() => refundShares([], 0)).toThrow(RangeError);
  });
});

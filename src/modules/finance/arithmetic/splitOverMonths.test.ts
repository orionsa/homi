import { describe, expect, it } from "vitest";

import { MAX_AGOROT } from "@/lib/money";

import { splitOverMonths } from "./splitOverMonths";

const sum = (parts: number[]) => parts.reduce((total, part) => total + part, 0);

describe("splitOverMonths", () => {
  it("003 AC-3.4 splitOverMonths: every amount from 1 to 10,000 agorot over 1–12 months adds up, leftover in the first month", () => {
    for (let months = 1; months <= 12; months++) {
      for (let amount = 1; amount <= 10_000; amount++) {
        const parts = splitOverMonths(amount, months);
        const each = Math.floor(amount / months);
        if (parts.length !== months) throw new Error(`${amount}/${months}: ${parts.length} parts`);
        if (sum(parts) !== amount) throw new Error(`${amount}/${months}: adds up to ${sum(parts)}`);
        // Every month but the first gets exactly the rounded-down share; the
        // first gets it plus fewer than `months` agorot.
        for (let index = 1; index < months; index++) {
          if (parts[index] !== each) throw new Error(`${amount}/${months}: part ${index}`);
        }
        const first = parts[0] ?? -1;
        if (first < each || first - each >= months) {
          throw new Error(`${amount}/${months}: first part ${first}`);
        }
      }
    }
  });

  it("003 AC-3.4 the largest amount splits exactly too", () => {
    for (let months = 1; months <= 12; months++) {
      expect(sum(splitOverMonths(MAX_AGOROT, months))).toBe(MAX_AGOROT);
    }
  });

  it("matches the worked examples", () => {
    expect(splitOverMonths(84000, 2)).toEqual([42000, 42000]);
    expect(splitOverMonths(100001, 3)).toEqual([33335, 33333, 33333]);
    expect(splitOverMonths(1, 2)).toEqual([1, 0]);
    expect(splitOverMonths(120000, 12)).toEqual(Array(12).fill(10000));
    expect(splitOverMonths(0, 3)).toEqual([0, 0, 0]);
  });

  it("refuses fractions, negative amounts and no months", () => {
    expect(() => splitOverMonths(12.5, 2)).toThrow(RangeError);
    expect(() => splitOverMonths(-1, 2)).toThrow(RangeError);
    expect(() => splitOverMonths(100, 0)).toThrow(RangeError);
    expect(() => splitOverMonths(100, 1.5)).toThrow(RangeError);
  });
});

import { describe, expect, it } from "vitest";

import { amountForTyping, MAX_AGOROT, parseShekels, toAgorot, type AmountError } from "./money";

describe("parseShekels", () => {
  it("003 AC-1.3 parseShekels accepts up to two decimals and refuses everything else", () => {
    const accepted: [string, number][] = [
      ["42", 4200],
      ["42.5", 4250],
      ["42.50", 4250],
      ["0.01", 1],
      ["0.05", 5],
      [".5", 50],
      ["12.", 1200],
      ["12,5", 1250],
      ["1250,50", 125050],
      ["1,250.5", 125050],
      ["1,250.50", 125050],
      ["1,250", 125000],
      ["1,250,000", 125000000],
      ["0042.50", 4250],
      ["  42.5  ", 4250],
      ["9999999.99", MAX_AGOROT],
      ["9,999,999.99", MAX_AGOROT],
      // Pasted from a Hebrew screen: direction marks and the ₪ sign.
      ["\u200f42.50", 4250],
      ["\u2068₪1,250.00\u2069", 125000],
      ["₪42", 4200],
    ];
    for (const [typed, agorot] of accepted) {
      expect(parseShekels(typed), typed).toEqual({ ok: true, agorot });
    }

    const refused: [string, AmountError][] = [
      ["", "empty"],
      ["   ", "empty"],
      ["0", "zero"],
      ["0.00", "zero"],
      ["0,0", "zero"],
      ["-5", "negative"],
      ["−5", "negative"],
      ["1.234", "too-many-decimals"],
      ["1,250.505", "too-many-decimals"],
      ["10000000", "too-large"],
      ["9999999.991", "too-many-decimals"],
      ["10,000,000.00", "too-large"],
      ["12345678901234567890", "too-large"],
      ["abc", "not-a-number"],
      ["4 2", "not-a-number"],
      ["—5", "negative"],
      ["－5", "negative"],
      ["₪-5", "negative"],
      ["1e3", "not-a-number"],
      ["+5", "not-a-number"],
      [".", "not-a-number"],
      [",", "not-a-number"],
      ["1.2.3", "not-a-number"],
      ["1,2345", "not-a-number"],
      ["12,345,67", "not-a-number"],
      ["1,25.00", "not-a-number"],
      // A dot followed by anything but digits (found in review: these gave NaN).
      ["1.,", "not-a-number"],
      ["12.5,", "not-a-number"],
      ["1,250.5,", "not-a-number"],
      [".,", "not-a-number"],
      ["1.000,50", "not-a-number"],
      // A comma group starting at zero can only mean decimals: three of them.
      ["0,001", "too-many-decimals"],
      ["0,500", "too-many-decimals"],
      ["٤٢", "not-a-number"],
    ];
    for (const [typed, error] of refused) {
      expect(parseShekels(typed), typed).toEqual({ ok: false, error });
    }
  });

  it("003 AC-1.3 one agora above the limit is refused, the limit itself is accepted", () => {
    expect(parseShekels("9999999.99")).toEqual({ ok: true, agorot: 999_999_999 });
    expect(parseShekels("10000000.00")).toEqual({ ok: false, error: "too-large" });
  });

  it("reads every amount from ₪0.01 to ₪100.00 exactly, with either decimal mark", () => {
    for (let agorot = 1; agorot <= 10_000; agorot++) {
      const shekels = Math.floor(agorot / 100);
      const cents = String(agorot % 100).padStart(2, "0");
      expect(parseShekels(`${shekels}.${cents}`)).toEqual({ ok: true, agorot });
      expect(parseShekels(`${shekels},${cents}`)).toEqual({ ok: true, agorot });
    }
  });
});

describe("toAgorot", () => {
  it("accepts whole numbers as numbers, strings and bigints", () => {
    expect(toAgorot(1250)).toBe(1250);
    expect(toAgorot("1250")).toBe(1250);
    expect(toAgorot(1250n)).toBe(1250);
    expect(toAgorot("-32000")).toBe(-32000);
    expect(toAgorot(0)).toBe(0);
    expect(toAgorot(String(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("refuses fractions, non-numbers and numbers too large to hold exactly", () => {
    const refused: unknown[] = [
      12.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      2 ** 53,
      "12.50",
      "1e3",
      "",
      " 12",
      "9007199254740993",
      2n ** 60n,
      null,
      undefined,
      {},
    ];
    for (const value of refused) {
      expect(() => toAgorot(value), String(value)).toThrow(RangeError);
    }
  });
});

describe("amountForTyping", () => {
  it("writes whole shekels without decimals and agorot with two digits", () => {
    expect(amountForTyping(125000)).toBe("1250");
    expect(amountForTyping(125050)).toBe("1250.50");
    expect(amountForTyping(5)).toBe("0.05");
    expect(amountForTyping(MAX_AGOROT)).toBe("9999999.99");
  });

  it("reads back to the same agorot", () => {
    for (const agorot of [1, 5, 10, 99, 100, 4250, 125050, MAX_AGOROT]) {
      expect(parseShekels(amountForTyping(agorot)), String(agorot)).toEqual({ ok: true, agorot });
    }
  });

  it("refuses fractions and negative amounts", () => {
    expect(() => amountForTyping(1.5)).toThrow(RangeError);
    expect(() => amountForTyping(-100)).toThrow(RangeError);
  });
});

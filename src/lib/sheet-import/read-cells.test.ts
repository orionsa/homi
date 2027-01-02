import { describe, expect, it } from "vitest";

import { date, ERROR } from "../../../tests/fakes/old-sheets";
import { daysIn, readAmount, readDay } from "./read-cells";
import type { SheetCell } from "./types";

const text = (value: string): SheetCell => ({ text: value, kind: "text" });
const number = (value: number, shown = String(value)): SheetCell => ({
  text: shown,
  number: value,
  kind: "number",
});

describe("reading an amount", () => {
  it("015 AC-3.4 the ways to write an amount are one amount, to the agora", () => {
    for (const written of [
      "1250.5",
      "1,250.50",
      "₪1,250.50",
      "1250.50 ₪",
      'ש"ח 1,250.5',
      "1,250.50 NIS",
    ]) {
      expect(readAmount(text(written)), written).toEqual({ ok: true, agorot: 125_050 });
    }
    // The cell's real value, not what it shows.
    expect(readAmount(number(1250.5, "₪1,251"))).toEqual({ ok: true, agorot: 125_050 });
    expect(readAmount(number(33.333333))).toEqual({ ok: true, agorot: 3333 });
    expect(readAmount(number(1.005))).toEqual({ ok: true, agorot: 101 });
    expect(readAmount(number(0.1 + 0.2))).toEqual({ ok: true, agorot: 30 });
  });

  it("015 AC-3.9 an amount that isn't a clear sum of shekels says why", () => {
    expect(readAmount(text("about 50"))).toEqual({ ok: false, why: "unreadable" });
    expect(readAmount(ERROR)).toEqual({ ok: false, why: "unreadable" });
    expect(readAmount(date("2026-01-03"))).toEqual({ ok: false, why: "unreadable" });
    expect(readAmount(number(0.5, "50%"))).toEqual({ ok: false, why: "unreadable" });
    expect(readAmount(number(1e15))).toEqual({ ok: false, why: "unreadable" });
    expect(readAmount(number(30, "$30.00"))).toEqual({ ok: false, why: "currency" });
    expect(readAmount(text("30 אירו"))).toEqual({ ok: false, why: "currency" });
    expect(readAmount(number(-20))).toEqual({ ok: false, why: "negative", agorot: -2000 });
    expect(readAmount(text("-20"))).toEqual({ ok: false, why: "negative", agorot: -2000 });
  });

  it("015 AC-3.2 nothing, a dash and zero aren't amounts to ask about", () => {
    expect(readAmount(null)).toEqual({ ok: false, why: "none" });
    expect(readAmount(text("-"))).toEqual({ ok: false, why: "none" });
    expect(readAmount(number(0))).toEqual({ ok: false, why: "zero" });
    expect(readAmount(number(0.001))).toEqual({ ok: false, why: "zero" });
  });
});

describe("reading a day", () => {
  it("015 AC-1.5 a day number is that day, and no date is the first", () => {
    expect(readDay(number(14), "2026-02")).toEqual({ ok: true, day: 14 });
    expect(readDay(text("14"), "2026-02")).toEqual({ ok: true, day: 14 });
    expect(readDay(null, "2026-02")).toEqual({ ok: true, day: 1 });
    expect(readDay(number(28), "2026-02")).toEqual({ ok: true, day: 28 });
    expect(readDay(number(29), "2028-02")).toEqual({ ok: true, day: 29 });
    for (const wrong of [number(29), number(0), number(3.125), text("soon"), ERROR]) {
      expect(readDay(wrong, "2026-02"), wrong.text).toEqual({ ok: false, why: "impossible" });
    }
    expect([daysIn("2026-04"), daysIn("2026-05")]).toEqual([30, 31]);
  });

  it("015 AC-1.6 only the day of a full date is used, and another month is unsure", () => {
    for (const cell of [text("03/04"), text("3.4.26"), text("03-04-2026"), date("2026-04-03")]) {
      // 3 April and 4 March are both ways to read it; May is neither.
      expect(readDay(cell, "2026-04"), cell.text).toEqual({ ok: true, day: 3 });
      expect(readDay(cell, "2026-03"), cell.text).toEqual({ ok: true, day: 4 });
      expect(readDay(cell, "2026-05"), cell.text).toMatchObject({ ok: false, why: "other-month" });
    }
    expect(readDay(text("2026-04-14"), "2026-04")).toEqual({ ok: true, day: 14 });
    // The right month of another year is another month.
    expect(readDay(text("14/04/2025"), "2026-04")).toMatchObject({ why: "other-month", day: 14 });
    // Day 31 doesn't exist in April.
    expect(readDay(date("2026-05-31"), "2026-04")).toMatchObject({ why: "other-month", day: null });
    expect(readDay(text("45/13"), "2026-04")).toEqual({ ok: false, why: "impossible" });
  });
});

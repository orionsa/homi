import { describe, expect, it } from "vitest";

import { formatDate, formatDay, formatMoney, formatMonth, formatWeekday, isolate } from "./format";

const JERUSALEM = "Asia/Jerusalem";

describe("formatMoney", () => {
  it("FR-011 shows 125000 agorot as ₪1,250.00", () => {
    expect(formatMoney(125000)).toBe("₪1,250.00");
  });

  it("FR-011 shows ₪ with thousands separators and two decimal places", () => {
    expect(formatMoney(0)).toBe("₪0.00");
    expect(formatMoney(5)).toBe("₪0.05");
    expect(formatMoney(99)).toBe("₪0.99");
    expect(formatMoney(100)).toBe("₪1.00");
    expect(formatMoney(123456789)).toBe("₪1,234,567.89");
    expect(formatMoney(-125050)).toBe("-₪1,250.50");
  });

  it("is exact for the largest safe amounts", () => {
    expect(formatMoney(Number.MAX_SAFE_INTEGER)).toBe("₪90,071,992,547,409.91");
  });

  it("refuses amounts that aren't whole agorot", () => {
    for (const bad of [12.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(() => formatMoney(bad), String(bad)).toThrow(RangeError);
    }
  });
});

describe("formatDate", () => {
  it("FR-011 shows a UTC time as day/month/year in the house time zone", () => {
    expect(formatDate(new Date("2026-03-02T10:00:00Z"), JERUSALEM)).toBe("02/03/2026");
  });

  it("FR-011 a late-evening UTC time is already the next day in Jerusalem (winter, UTC+2)", () => {
    const moment = new Date("2026-03-01T22:30:00Z"); // 00:30 on 2 March in Jerusalem
    expect(formatDate(moment, "UTC")).toBe("01/03/2026");
    expect(formatDate(moment, JERUSALEM)).toBe("02/03/2026");
  });

  it("FR-011 follows summer time in Jerusalem (UTC+3) on both sides of midnight", () => {
    expect(formatDate(new Date("2026-07-01T20:59:00Z"), JERUSALEM)).toBe("01/07/2026");
    expect(formatDate(new Date("2026-07-01T21:00:00Z"), JERUSALEM)).toBe("02/07/2026");
  });

  it("crosses the year boundary in the house time zone", () => {
    expect(formatDate(new Date("2026-12-31T22:00:00Z"), JERUSALEM)).toBe("01/01/2027");
  });

  it("refuses an invalid date", () => {
    expect(() => formatDate(new Date("not a date"), JERUSALEM)).toThrow(RangeError);
  });
});

describe("mixed-direction text", () => {
  it("formatted values contain only visible characters and Western digits", () => {
    // No hidden direction marks (Intl's Hebrew style adds them), so the value
    // compares, copies and searches as what it looks like.
    for (const value of [formatMoney(125000), formatDate(new Date(0), JERUSALEM)]) {
      expect(value).toMatch(/^[-₪0-9,./]+$/);
    }
  });

  it("isolate wraps an English word or an amount for use inside Hebrew text", () => {
    const sentence = `שילמת ${isolate(formatMoney(125000))} ל-${isolate("Wolt")}`;
    expect(sentence).toBe("שילמת ⁨₪1,250.00⁩ ל-⁨Wolt⁩");
    // Every isolate is closed, so nothing leaks into the words after it.
    expect(sentence.split("⁨").length).toBe(sentence.split("⁩").length);
  });

  it("isolate also protects Hebrew inside English text", () => {
    expect(`Paid by ${isolate("אורית")}`).toBe("Paid by ⁨אורית⁩");
  });
});

describe("formatWeekday", () => {
  it("names the day in the person's language, long or short, whatever the machine's time zone", () => {
    const before = process.env.TZ;
    try {
      for (const zone of ["America/New_York", "Pacific/Auckland"]) {
        process.env.TZ = zone;
        expect(formatWeekday("2026-12-25", "en")).toBe("Friday");
        expect(formatWeekday("2026-12-25", "en", "short")).toBe("Fri");
        expect(formatWeekday("2026-12-25", "he")).toBe("יום שישי");
      }
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });
});

describe("formatMonth", () => {
  it("names the month and year in the person's language", () => {
    expect(formatMonth("2027-03", "en")).toBe("March 2027");
    expect(formatMonth("2027-03", "he")).toBe("מרץ 2027");
    expect(formatMonth("2026-12", "en")).toBe("December 2026");
    expect(formatMonth("2027-01", "he")).toBe("ינואר 2027");
  });

  it("never moves to the month before, whatever the machine's time zone", () => {
    // The first of the month at midnight UTC is still the 31st in New York,
    // and already the 1st in Auckland: neither may change the month.
    const before = process.env.TZ;
    try {
      for (const zone of ["America/New_York", "Pacific/Auckland", "Asia/Jerusalem"]) {
        process.env.TZ = zone;
        expect(new Date(0).getTimezoneOffset(), zone).not.toBe(0);
        expect(formatMonth("2027-04", "en"), zone).toBe("April 2027");
        expect(formatMonth("2027-01", "he"), zone).toBe("ינואר 2027");
      }
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });

  it("refuses anything that isn't YYYY-MM", () => {
    for (const bad of ["2027-13", "2027-00", "2027-3", "0000-01", "2027-03-01", ""]) {
      expect(() => formatMonth(bad, "en"), bad).toThrow(RangeError);
    }
  });
});

describe("formatDay", () => {
  it("shows a day as day/month/year, like every date", () => {
    expect(formatDay("2027-03-02")).toBe("02/03/2027");
    expect(formatDay("2028-02-29")).toBe("29/02/2028");
  });

  it("refuses anything that isn't a day", () => {
    expect(() => formatDay("2027-03")).toThrow(RangeError);
    expect(() => formatDay("")).toThrow(RangeError);
  });
});

import { describe, expect, it } from "vitest";

import {
  addMonths,
  canImportInto,
  firstDayOf,
  importableMonths,
  isDay,
  isMonth,
  lastDayOf,
  monthOf,
  monthsBetween,
  todayIn,
} from "./months";

const JERUSALEM = "Asia/Jerusalem";

describe("todayIn", () => {
  it("uses the house's time zone around midnight on a month's last day", () => {
    // Winter: Israel is UTC+2. 23:59 on 31 January in Israel is 21:59 UTC.
    expect(todayIn(JERUSALEM, new Date("2027-01-31T21:59:00Z"))).toBe("2027-01-31");
    // 00:00 on 1 February in Israel is 22:00 UTC on 31 January: already February.
    expect(todayIn(JERUSALEM, new Date("2027-01-31T22:00:00Z"))).toBe("2027-02-01");
    // Summer: Israel is UTC+3. 00:30 on 1 August in Israel is 21:30 UTC on 31 July.
    expect(todayIn(JERUSALEM, new Date("2027-07-31T21:30:00Z"))).toBe("2027-08-01");
    expect(todayIn(JERUSALEM, new Date("2027-07-31T20:59:00Z"))).toBe("2027-07-31");
  });

  it("follows both daylight-saving changes", () => {
    // Clocks go forward on Friday 26 March 2027 at 02:00 (UTC+2 → UTC+3).
    expect(todayIn(JERUSALEM, new Date("2027-03-25T21:59:00Z"))).toBe("2027-03-25");
    expect(todayIn(JERUSALEM, new Date("2027-03-25T22:00:00Z"))).toBe("2027-03-26");
    expect(todayIn(JERUSALEM, new Date("2027-03-26T20:59:00Z"))).toBe("2027-03-26");
    expect(todayIn(JERUSALEM, new Date("2027-03-26T21:00:00Z"))).toBe("2027-03-27");
    // Clocks go back on Sunday 31 October 2027 at 02:00 (UTC+3 → UTC+2).
    expect(todayIn(JERUSALEM, new Date("2027-10-30T20:59:00Z"))).toBe("2027-10-30");
    expect(todayIn(JERUSALEM, new Date("2027-10-30T21:00:00Z"))).toBe("2027-10-31");
    expect(todayIn(JERUSALEM, new Date("2027-10-31T21:59:00Z"))).toBe("2027-10-31");
    expect(todayIn(JERUSALEM, new Date("2027-10-31T22:00:00Z"))).toBe("2027-11-01");
  });

  it("reaches 29 February in a leap year", () => {
    expect(todayIn(JERUSALEM, new Date("2028-02-28T22:00:00Z"))).toBe("2028-02-29");
    expect(todayIn(JERUSALEM, new Date("2028-02-29T22:00:00Z"))).toBe("2028-03-01");
  });

  it("doesn't depend on the server's own time zone", () => {
    const moment = new Date("2027-12-31T22:30:00Z");
    expect(todayIn(JERUSALEM, moment)).toBe("2028-01-01");
    expect(todayIn("UTC", moment)).toBe("2027-12-31");
    expect(todayIn("America/New_York", moment)).toBe("2027-12-31");
  });
});

describe("month arithmetic", () => {
  it("monthOf takes the month of a day", () => {
    expect(monthOf("2027-03-31")).toBe("2027-03");
    expect(monthOf("2028-02-29")).toBe("2028-02");
    expect(() => monthOf("2027-02-29")).toThrow(RangeError);
    expect(() => monthOf("2027-3-1")).toThrow(RangeError);
  });

  it("addMonths crosses years both ways", () => {
    expect(addMonths("2027-11", 3)).toBe("2028-02");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addMonths("2027-03", 0)).toBe("2027-03");
    expect(addMonths("2027-03", 12)).toBe("2028-03");
    expect(addMonths("2027-03", -26)).toBe("2025-01");
    expect(() => addMonths("2027-03", 1.5)).toThrow(RangeError);
    expect(() => addMonths("2027-13", 1)).toThrow(RangeError);
  });

  it("monthsBetween counts months, negative when going back", () => {
    expect(monthsBetween("2027-11", "2028-02")).toBe(3);
    expect(monthsBetween("2028-02", "2027-11")).toBe(-3);
    expect(monthsBetween("2027-05", "2027-05")).toBe(0);
    for (let count = -30; count <= 30; count++) {
      expect(monthsBetween("2027-06", addMonths("2027-06", count))).toBe(count);
    }
  });

  it("firstDayOf gives the database's form of a month", () => {
    expect(firstDayOf("2027-03")).toBe("2027-03-01");
    expect(() => firstDayOf("2027-00")).toThrow(RangeError);
  });

  it("lastDayOf knows every month of a leap and a common year", () => {
    const common = ["31", "28", "31", "30", "31", "30", "31", "31", "30", "31", "30", "31"];
    const leap = ["31", "29", "31", "30", "31", "30", "31", "31", "30", "31", "30", "31"];
    for (let month = 1; month <= 12; month++) {
      const mm = String(month).padStart(2, "0");
      expect(lastDayOf(`2027-${mm}`)).toBe(`2027-${mm}-${common[month - 1]}`);
      expect(lastDayOf(`2028-${mm}`)).toBe(`2028-${mm}-${leap[month - 1]}`);
    }
    // Century years are leap years only every 400 years.
    expect(lastDayOf("2100-02")).toBe("2100-02-28");
    expect(lastDayOf("2000-02")).toBe("2000-02-29");
  });

  it("isDay and isMonth accept only real ones", () => {
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("2027-02-29")).toBe(false);
    expect(isDay("2027-04-31")).toBe(false);
    expect(isDay("2027-04-30")).toBe(true);
    expect(isDay("2027-4-30")).toBe(false);
    expect(isMonth("2027-12")).toBe(true);
    expect(isMonth("2027-13")).toBe(false);
    expect(isMonth("2027-00")).toBe(false);
    expect(isMonth("2027-1")).toBe(false);
    // Year 0000 doesn't exist (Postgres refuses it), and ?month= comes from the address.
    expect(isMonth("0000-01")).toBe(false);
    expect(isDay("0000-01-01")).toBe(false);
    expect(isMonth("0001-01")).toBe(true);
    expect(() => firstDayOf("0000-01")).toThrow(RangeError);
  });
});

describe("the months that past money can be imported into", () => {
  it("015 AC-1.5 are over, and no further back than the export's ten years", () => {
    const today = "2027-01-02";
    expect(canImportInto("2027-02", today)).toBe("not-over");
    expect(canImportInto("2027-01", today)).toBe("not-over");
    expect(canImportInto("2026-12", today)).toBe("ok");
    expect(canImportInto("2017-02", today)).toBe("ok");
    expect(canImportInto("2017-01", today)).toBe("too-old");
    expect(canImportInto("0026-01", today)).toBe("too-old");

    const months = importableMonths(today);
    expect([months[0], months.at(-1), months.length]).toEqual(["2026-12", "2017-02", 119]);
    expect(months.every((month) => canImportInto(month, today) === "ok")).toBe(true);
  });
});

import { describe, expect, it } from "vitest";

import { isDue } from "./due";

const never = { lastRefreshedAt: null, lastTriedAt: null };

/** How often a job at minute 45 of every hour refreshes, over some UTC hours. */
function refreshesOver(from: string, hours: number, timeZone: string): string[] {
  const start = Date.parse(from);
  let lastRefreshedAt = new Date(start);
  const refreshed: string[] = [];
  for (let hour = 0; hour < hours; hour += 1) {
    const now = new Date(start + hour * 3_600_000 + 45 * 60_000);
    if (!isDue({ lastRefreshedAt, lastTriedAt: lastRefreshedAt }, now, timeZone)) continue;
    lastRefreshedAt = now;
    refreshed.push(now.toISOString());
  }
  return refreshed;
}

describe("whether a spreadsheet is due", () => {
  it("011 AC-3.8 a spreadsheet is due once a night after 03:00 on the house's clocks", () => {
    // Israel in winter is UTC+2: 03:00 is 01:00 UTC.
    const jerusalem = "Asia/Jerusalem";
    expect(isDue(never, new Date("2027-01-10T00:59:59Z"), jerusalem)).toBe(false);
    expect(isDue(never, new Date("2027-01-10T01:00:00Z"), jerusalem)).toBe(true);
    // New York in winter is UTC-5: 03:00 is 08:00 UTC.
    const newYork = "America/New_York";
    expect(isDue(never, new Date("2027-01-10T07:59:59Z"), newYork)).toBe(false);
    expect(isDue(never, new Date("2027-01-10T08:00:00Z"), newYork)).toBe(true);

    const threeDays = refreshesOver("2027-01-10T00:00:00Z", 72, jerusalem);
    expect(threeDays).toEqual([
      "2027-01-10T01:45:00.000Z",
      "2027-01-11T01:45:00.000Z",
      "2027-01-12T01:45:00.000Z",
    ]);
  });

  it("011 AC-3.8 a night when the clocks change still has one refresh", () => {
    // Israel: forward on Friday 26 March 2027, back on Sunday 31 October 2027.
    expect(refreshesOver("2027-03-25T12:00:00Z", 24, "Asia/Jerusalem")).toEqual([
      "2027-03-26T00:45:00.000Z",
    ]);
    expect(refreshesOver("2027-10-30T12:00:00Z", 24, "Asia/Jerusalem")).toEqual([
      "2027-10-31T01:45:00.000Z",
    ]);
    // New York: forward on 14 March 2027, back on 7 November 2027.
    expect(refreshesOver("2027-03-13T12:00:00Z", 24, "America/New_York")).toEqual([
      "2027-03-14T07:45:00.000Z",
    ]);
    expect(refreshesOver("2027-11-06T12:00:00Z", 24, "America/New_York")).toEqual([
      "2027-11-07T08:45:00.000Z",
    ]);
  });

  it("011 AC-4.3 a failed try waits for the next night", () => {
    const zone = "Asia/Jerusalem";
    const lastRefreshedAt = new Date("2027-01-09T01:45:00Z");
    const lastTriedAt = new Date("2027-01-10T01:45:00Z");
    expect(isDue({ lastRefreshedAt, lastTriedAt }, new Date("2027-01-10T02:45:00Z"), zone)).toBe(
      false,
    );
    expect(isDue({ lastRefreshedAt, lastTriedAt }, new Date("2027-01-10T23:45:00Z"), zone)).toBe(
      false,
    );
    expect(isDue({ lastRefreshedAt, lastTriedAt }, new Date("2027-01-11T01:45:00Z"), zone)).toBe(
      true,
    );
  });

  it("an export made today waits for the next night", () => {
    const times = { lastRefreshedAt: new Date("2027-01-10T18:00:00Z"), lastTriedAt: null };
    expect(isDue(times, new Date("2027-01-10T20:45:00Z"), "Asia/Jerusalem")).toBe(false);
    expect(isDue(times, new Date("2027-01-11T01:45:00Z"), "Asia/Jerusalem")).toBe(true);
  });
});

import { localDayAndTime, zonedMoment, type Time } from "@/lib/zoned-time";

/**
 * When a spreadsheet kept up to date is refreshed (spec 011, research R9;
 * AC-3.8). The job runs every hour; this makes it once a night. Pure: "now"
 * is passed in.
 */

/** The night's start on the house's clocks: the day before is complete by then. */
export const REFRESH_FROM: Time = "03:00";

export type RefreshTimes = {
  /** The last successful export or refresh, or null. */
  lastRefreshedAt: Date | null;
  /** When its last refresh was tried, whatever came of it, or null. */
  lastTriedAt: Date | null;
};

/**
 * Whether it's due now: today's 03:00 has passed in the house's time zone,
 * and since then it was neither refreshed nor tried. One try a night: the
 * hourly job would otherwise count three failed nights in three hours (AC-4.3).
 */
export function isDue(times: RefreshTimes, now: Date, timeZone: string): boolean {
  const tonight = zonedMoment(localDayAndTime(now, timeZone).day, REFRESH_FROM, timeZone);
  if (now < tonight) return false;
  const since = (moment: Date | null) => moment !== null && moment >= tonight;
  return !since(times.lastRefreshedAt) && !since(times.lastTriedAt);
}

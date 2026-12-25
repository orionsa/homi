import { monthsBetween, type Month } from "@/lib/months";

/**
 * Whether the house's money can be exported (spec 011, AC-1.5; research R8).
 * Pure: the months are passed in.
 */

/**
 * Ten years of month tabs. An expense typed with the year 0026 would make
 * thousands of tabs, which no spreadsheet holds; Homi stops and says where
 * the money starts, instead of leaving months out (product owner, 2026-12-25).
 */
export const MAX_MONTHS = 120;

export type ExportRange =
  | { kind: "ok" }
  /** No money yet, or only in months still to come. */
  | { kind: "nothing" }
  /** `firstMonth` is where the house's money starts. */
  | { kind: "too_long"; firstMonth: Month };

export function exportRange(firstMonth: Month | null, currentMonth: Month): ExportRange {
  if (firstMonth === null || firstMonth > currentMonth) return { kind: "nothing" };
  if (monthsBetween(firstMonth, currentMonth) + 1 > MAX_MONTHS) {
    return { kind: "too_long", firstMonth };
  }
  return { kind: "ok" };
}

import { lastDayOf, type Month } from "@/lib/months";
import { MAX_AGOROT, parseShekels } from "@/lib/money";

import { tidy, withoutQuotes } from "./text";
import type { SheetCell } from "./types";

/**
 * Reading one cell of an old sheet (spec 015, AC-1.5, AC-1.6, AC-3.4; research
 * R3, R13): its value, or why Homi isn't sure of it. Pure.
 */

export type ReadAmount =
  | { ok: true; agorot: number }
  | { ok: false; why: "none" | "zero" | "unreadable" | "currency" }
  /** What it says, for comparing with the sheet's own total (AC-3.8). */
  | { ok: false; why: "negative"; agorot: number };

/** Signs, codes and names of money that isn't shekels. */
const OTHER_CURRENCY =
  /[$€£¥₽₴₹₺฿]|(?<!\p{L})(USD|EUR|GBP|CHF|JPY|CAD|AUD|TRY|THB|PLN|HUF|CZK|RON|BGN|GEL|JOD|EGP|AED)(?!\p{L})|דולר|אירו|יורו|ליש["״]?ט/iu;
/** Shekels written in words: ש״ח, שח, NIS, ILS. Quotes are already gone. */
const SHEKEL_WORDS = /(?<!\p{L})(שח|nis|ils)(?!\p{L})/giu;

/** An amount to the nearest agora, however it's written (AC-3.4). */
export function readAmount(cell: SheetCell | null): ReadAmount {
  if (cell === null) return { ok: false, why: "none" };
  if (cell.kind === "error" || cell.kind === "date") return { ok: false, why: "unreadable" };
  const text = tidy(cell.text);
  if (OTHER_CURRENCY.test(text)) return { ok: false, why: "currency" };
  if (cell.number !== undefined) {
    if (text.includes("%")) return { ok: false, why: "unreadable" };
    // A half agora such as 1.005 is a hair less in the computer's numbers.
    const agorot = Math.round(Number((cell.number * 100).toFixed(6)));
    if (agorot === 0) return { ok: false, why: "zero" };
    if (Math.abs(agorot) > MAX_AGOROT) return { ok: false, why: "unreadable" };
    return agorot < 0 ? { ok: false, why: "negative", agorot } : { ok: true, agorot };
  }
  // A lone dash is how people write "nothing".
  if (/^[-−‐–—]*$/.test(text)) return { ok: false, why: "none" };
  const plain = withoutQuotes(text).replace(SHEKEL_WORDS, "").replaceAll("₪", "").trim();
  const parsed = parseShekels(plain);
  if (parsed.ok) return { ok: true, agorot: parsed.agorot };
  if (parsed.error === "zero") return { ok: false, why: "zero" };
  if (parsed.error === "negative") {
    const size = parseShekels(plain.slice(1));
    if (size.ok) return { ok: false, why: "negative", agorot: -size.agorot };
  }
  return { ok: false, why: "unreadable" };
}

export type ReadDay =
  | { ok: true; day: number }
  | { ok: false; why: "impossible" }
  /** A full date in another month; `day` is its day when the chosen month has it. */
  | { ok: false; why: "other-month"; day: number | null };

export const daysIn = (month: Month): number => Number(lastDayOf(month).slice(8));

/**
 * The day of the chosen month a cell means (AC-1.5, AC-1.6). The month comes
 * only from the adult: a full date gives its day, and is unsure when no way of
 * reading it is in that month.
 */
export function readDay(cell: SheetCell | null, month: Month): ReadDay {
  // No date at all is the first of the month.
  if (cell === null) return { ok: true, day: 1 };
  if (cell.kind === "error") return { ok: false, why: "impossible" };
  if (cell.kind === "date") {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(cell.number ?? 0) * 86_400_000);
    return fitting(month, date.getUTCDate(), date.getUTCMonth() + 1, date.getUTCFullYear());
  }
  const text = tidy(cell.text);
  const whole = /^(\d{1,2})\.?$/.exec(text);
  if (whole || Number.isInteger(cell.number)) {
    const day = Number(whole?.[1] ?? cell.number);
    return day >= 1 && day <= daysIn(month) ? { ok: true, day } : { ok: false, why: "impossible" };
  }
  const yearFirst = /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/.exec(text);
  if (yearFirst) {
    return fitting(month, Number(yearFirst[3]), Number(yearFirst[2]), Number(yearFirst[1]));
  }
  // "14/01", "14.1.26" or "14-01-2026"; without a year, the chosen month's.
  const written = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}|\d{2}))?$/.exec(text);
  if (!written) return { ok: false, why: "impossible" };
  const [, first, second, year] = written;
  return fitting(
    month,
    Number(first),
    Number(second),
    year === undefined ? Number(month.slice(0, 4)) : Number(year.length === 2 ? `20${year}` : year),
  );
}

/** A day and a month in the order written, or swapped when only that fits (03/04). */
function fitting(month: Month, day: number, monthNumber: number, year: number): ReadDay {
  const [chosenYear, chosenMonth] = month.split("-").map(Number);
  const last = daysIn(month);
  for (const [d, m] of [
    [day, monthNumber],
    [monthNumber, day],
  ] as const) {
    if (year === chosenYear && m === chosenMonth && d >= 1 && d <= last)
      return { ok: true, day: d };
  }
  const isDate =
    (monthNumber >= 1 && monthNumber <= 12 && day >= 1 && day <= 31) ||
    (day >= 1 && day <= 12 && monthNumber >= 1 && monthNumber <= 31);
  if (!isDate) return { ok: false, why: "impossible" };
  return { ok: false, why: "other-month", day: day >= 1 && day <= last ? day : null };
}

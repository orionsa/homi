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

/** A full date as it's written: its first two numbers, and its year. */
type FullDate = { day: number; monthNumber: number; year: number; yearFirst: boolean };

function fullDate(cell: SheetCell, month: Month): FullDate | null {
  if (cell.kind === "date") {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(cell.number ?? 0) * 86_400_000);
    return {
      day: date.getUTCDate(),
      monthNumber: date.getUTCMonth() + 1,
      year: date.getUTCFullYear(),
      yearFirst: false,
    };
  }
  const text = tidy(cell.text);
  const yearFirst = /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/.exec(text);
  if (yearFirst) {
    const [, year, monthNumber, day] = yearFirst.map(Number);
    return { day: day!, monthNumber: monthNumber!, year: year!, yearFirst: true };
  }
  // "14/01", "14.1.26" or "14-01-2026"; without a year, the chosen month's.
  const written = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}|\d{2}))?$/.exec(text);
  if (!written) return null;
  const [, first, second, year = month.slice(0, 4)] = written;
  return {
    day: Number(first),
    monthNumber: Number(second),
    year: Number(year.length === 2 ? `20${year}` : year),
    yearFirst: false,
  };
}

/**
 * How a column's full dates are read: as they're written (day first), or
 * swapped. Null when nothing in the column says which.
 */
export type DateOrder = "written" | "swapped" | null;
export type DateOrders = { dates: DateOrder; texts: DateOrder };
const UNKNOWN: DateOrders = { dates: null, texts: null };

/**
 * What a column's own dates say about their order (AC-1.6): a number over 12
 * can only be a day. Google leaves as text a date it can't read its own way
 * round, such as 20/04 in an American sheet; then the ones it did read are the
 * wrong way round.
 */
export function dateOrders(cells: readonly (SheetCell | null)[], month: Month): DateOrders {
  const full = (kind: SheetCell["kind"]) =>
    cells.flatMap((cell) => (cell?.kind === kind ? (fullDate(cell, month) ?? []) : []));
  const texts = full("text").filter((date) => !date.yearFirst);
  const dayFirst = texts.some(({ day, monthNumber }) => day > 12 && monthNumber <= 12);
  const monthFirst = texts.some(({ day, monthNumber }) => monthNumber > 12 && day <= 12);
  return {
    dates: full("date").some(({ day }) => day > 12)
      ? "written"
      : dayFirst || monthFirst
        ? "swapped"
        : null,
    texts: dayFirst === monthFirst ? null : dayFirst ? "written" : "swapped",
  };
}

/**
 * The day of the chosen month a cell means (AC-1.5, AC-1.6). The month comes
 * only from the adult: a full date gives its day, and is unsure when it isn't
 * in that month, or would be only the other way round and nothing in its
 * column says that's how it's written.
 */
export function readDay(
  cell: SheetCell | null,
  month: Month,
  orders: DateOrders = UNKNOWN,
): ReadDay {
  // No date at all is the first of the month.
  if (cell === null) return { ok: true, day: 1 };
  if (cell.kind === "error") return { ok: false, why: "impossible" };
  const text = tidy(cell.text);
  const whole = /^(\d{1,2})\.?$/.exec(text);
  if (cell.kind !== "date" && (whole || Number.isInteger(cell.number))) {
    const day = Number(whole?.[1] ?? cell.number);
    return day >= 1 && day <= daysIn(month) ? { ok: true, day } : { ok: false, why: "impossible" };
  }
  const date = fullDate(cell, month);
  if (date === null) return { ok: false, why: "impossible" };
  const order = date.yearFirst ? "written" : cell.kind === "date" ? orders.dates : orders.texts;
  return dayIn(month, date, order);
}

function dayIn(month: Month, { day, monthNumber, year }: FullDate, order: DateOrder): ReadDay {
  const [chosenYear, chosenMonth] = month.split("-").map(Number);
  const last = daysIn(month);
  const fits = (d: number, m: number) =>
    year === chosenYear && m === chosenMonth && d >= 1 && d <= last;
  if (order !== "swapped" && fits(day, monthNumber)) return { ok: true, day };
  if (order === "swapped" && fits(monthNumber, day)) return { ok: true, day: monthNumber };

  const isDate = (d: number, m: number) => m >= 1 && m <= 12 && d >= 1 && d <= 31;
  if (!isDate(day, monthNumber) && !isDate(monthNumber, day)) {
    return { ok: false, why: "impossible" };
  }
  // Its day as it's read; with no order known, the reading that fits the month.
  const swapped = order === "swapped" || (order === null && fits(monthNumber, day));
  const meant = swapped ? monthNumber : day;
  return { ok: false, why: "other-month", day: meant >= 1 && meant <= last ? meant : null };
}

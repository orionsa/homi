/**
 * Months and days in the house's calendar (spec 003, research R4).
 *
 * - A **day** is `"YYYY-MM-DD"`, the same as a Postgres `date`: a day in the
 *   house's calendar, never a moment, so it has no time zone to get wrong.
 * - A **month** is `"YYYY-MM"`, as in the money screen's address
 *   (`/money?month=2027-03`). In the database a month is the date of its first
 *   day (`firstDayOf`).
 *
 * Only `todayIn` involves a time zone: "today" and "this month" are worked
 * out once per request from the house's time zone (`Asia/Jerusalem`), never
 * from the server's clock settings. Everything else here is plain calendar
 * arithmetic on these strings.
 */

/** A day in the house's calendar: "2027-03-31". */
export type Day = string;

/** A calendar month: "2027-03". */
export type Month = string;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH = /^(\d{4})-(\d{2})$/;

/** Whether `text` is a real day ("2027-02-29" isn't: 2027 isn't a leap year). */
export function isDay(text: string): boolean {
  const match = DAY.exec(text);
  if (!match) return false;
  const [, year, month, day] = match.map(Number) as [number, number, number, number];
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month);
}

/** Whether `text` is a month ("2027-13" isn't, nor is year 0000, which Postgres refuses). */
export function isMonth(text: string): boolean {
  const match = MONTH.exec(text);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return year >= 1 && month >= 1 && month <= 12;
}

/**
 * Today's date in the given time zone, for example the house's
 * "Asia/Jerusalem". At 23:30 UTC on 31 March it is already 1 April in Israel.
 * `now` is for tests.
 */
export function todayIn(timeZone: string, now: Date = new Date()): Day {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((each) => each.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** The month a day is in: "2027-03-31" → "2027-03". */
export function monthOf(day: Day): Month {
  assertDay(day);
  return day.slice(0, 7);
}

/** The month `count` months later (or earlier, when negative): ("2027-11", 3) → "2028-02". */
export function addMonths(month: Month, count: number): Month {
  const { year, month: number } = readMonth(month);
  if (!Number.isSafeInteger(count)) throw new RangeError("addMonths expects a whole number");
  const index = year * 12 + (number - 1) + count;
  return monthFromIndex(index);
}

/** How many months from `from` to `to`: ("2027-11", "2028-02") → 3; negative when `to` is earlier. */
export function monthsBetween(from: Month, to: Month): number {
  return monthIndex(to) - monthIndex(from);
}

/** The month's first day, as the database stores a month: "2027-03" → "2027-03-01". */
export function firstDayOf(month: Month): Day {
  readMonth(month);
  return `${month}-01`;
}

/** The month's last day: "2028-02" → "2028-02-29". */
export function lastDayOf(month: Month): Day {
  const { year, month: number } = readMonth(month);
  return `${month}-${String(daysIn(year, number)).padStart(2, "0")}`;
}

/**
 * Ten years of months, this one included: what the export puts in one
 * spreadsheet (spec 011, AC-1.5), and so how far back an import may go (spec
 * 015, FR-006). One number for both, or an import could make the house's money
 * too long to export.
 */
export const MAX_MONTHS = 120;

/** Whether past money can be imported into a month: it's over, and not too far back (spec 015, AC-1.5). */
export function canImportInto(month: Month, today: Day): "ok" | "not-over" | "too-old" {
  const monthsAgo = monthsBetween(month, monthOf(today));
  if (monthsAgo < 1) return "not-over";
  return monthsAgo + 1 > MAX_MONTHS ? "too-old" : "ok";
}

/** Every month that can be imported into, the latest first. */
export const importableMonths = (today: Day): Month[] =>
  Array.from({ length: MAX_MONTHS - 1 }, (_, index) => addMonths(monthOf(today), -index - 1));

function readMonth(month: Month): { year: number; month: number } {
  if (!isMonth(month)) throw new RangeError(`Not a month: ${month}`);
  return { year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)) };
}

function assertDay(day: Day): void {
  if (!isDay(day)) throw new RangeError(`Not a day: ${day}`);
}

function monthIndex(month: Month): number {
  const { year, month: number } = readMonth(month);
  return year * 12 + (number - 1);
}

function monthFromIndex(index: number): Month {
  const year = Math.floor(index / 12);
  const number = index - year * 12 + 1;
  if (year < 1 || year > 9999) throw new RangeError("Month out of range");
  return `${String(year).padStart(4, "0")}-${String(number).padStart(2, "0")}`;
}

/** Days in a month of a year, with the Gregorian leap-year rule. */
function daysIn(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

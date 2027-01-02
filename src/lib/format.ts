/**
 * How money and dates look on screen (spec 001, FR-011).
 *
 * Both look the same in Hebrew and in English (product owner's decision,
 * T009): money as "₪1,250.00", dates as day/month/year with slashes,
 * "02/03/2026". Dates are shown in the house's time zone; the database stores
 * every time in UTC.
 */

/** Money is stored as whole agorot (1 shekel = 100 agorot), never as a fraction. */
export function formatMoney(agorot: number): string {
  if (!Number.isSafeInteger(agorot)) {
    throw new RangeError("formatMoney expects a whole number of agorot");
  }
  // Split into shekels and agorot with integer arithmetic, so no rounding
  // can ever change an amount.
  const sign = agorot < 0 ? "-" : "";
  const absolute = Math.abs(agorot);
  const shekels = Math.trunc(absolute / 100);
  const cents = absolute % 100;
  const groupedShekels = shekelsFormat.format(shekels);
  return `${sign}₪${groupedShekels}.${String(cents).padStart(2, "0")}`;
}

// Western digits with comma thousands separators: "1,250".
const shekelsFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
  useGrouping: true,
});

/**
 * A date as day/month/year ("02/03/2026") in the given time zone, for example
 * the house's "Asia/Jerusalem". The same moment can be a different day in
 * different time zones, so the time zone is always required.
 */
export function formatDate(moment: Date, timeZone: string): string {
  if (Number.isNaN(moment.getTime())) {
    throw new RangeError("formatDate expects a valid date");
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(moment);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  // Built from the parts, so the order and the "/" never depend on a
  // language's own date style.
  return `${part("day")}/${part("month")}/${part("year")}`;
}

/**
 * Wraps a value in Unicode direction isolation (FSI … PDI), so an English word
 * or an amount inside Hebrew text (or the reverse) keeps its own direction and
 * doesn't reorder the words around it. Use it when building plain text, such
 * as a notification. Inside React, use the `<bdi>` element instead.
 */
export function isolate(text: string): string {
  return `⁨${text}⁩`;
}

/**
 * A month's name and year in the person's language: "March 2027", "מרץ 2027"
 * (spec 003, the month switcher). `month` is "YYYY-MM" (src/lib/months.ts);
 * it names a calendar month, not a moment, so it's read in UTC and no time
 * zone can move it to the month before.
 */
export function formatMonth(month: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  const year = Number(match?.[1]);
  const monthNumber = Number(match?.[2]);
  if (!match || year < 1 || monthNumber < 1 || monthNumber > 12) {
    throw new RangeError("formatMonth expects a month as YYYY-MM");
  }
  const firstDay = new Date(0);
  firstDay.setUTCFullYear(year, monthNumber - 1, 1);
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(firstDay);
}

/** A month's name alone, from its number: 3 is "March", "מרץ" (spec 015). */
export const formatMonthName = (monthNumber: number, locale: string): string =>
  new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, monthNumber - 1, 1)),
  );

/**
 * A day's name in the person's language: "Tuesday", "יום שלישי", or short,
 * "Tue". Read in UTC, as `formatMonth` is, so the day never shifts.
 */
export function formatWeekday(
  day: string,
  locale: string,
  style: "long" | "short" = "long",
): string {
  return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/**
 * A day in the house's calendar ("2027-03-02", src/lib/months.ts) shown like
 * every other date: "02/03/2027". A day isn't a moment, so no time zone is
 * involved.
 */
export function formatDay(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) throw new RangeError("formatDay expects a day as YYYY-MM-DD");
  return `${match[3]}/${match[2]}/${match[1]}`;
}

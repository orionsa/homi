/**
 * Amounts from the keyboard to the database (spec 003, research R1).
 *
 * Money is whole agorot everywhere (constitution III): ₪12.50 is 1250. Two
 * functions keep fractions out of every path:
 *
 * - `parseShekels` turns what a person typed into agorot. It reads the digits
 *   as text (whole shekels, then at most two decimal digits) and never
 *   multiplies a fraction, so "0.1 + 0.2" problems can't happen.
 * - `toAgorot` checks every amount read back from the database: the driver
 *   may hand over a number, a string or a bigint, and only a whole number that
 *   JavaScript holds exactly is accepted.
 *
 * Showing an amount is spec 001's `formatMoney` (src/lib/format.ts).
 */

/** The largest amount someone may type: ₪9,999,999.99 (spec 003, AC-1.3). */
export const MAX_AGOROT = 999_999_999;

/** Why a typed amount was refused; each is a message in messages/*.json "amountErrors". */
export type AmountError =
  "empty" | "negative" | "not-a-number" | "too-many-decimals" | "zero" | "too-large";

export type ParsedAmount = { ok: true; agorot: number } | { ok: false; error: AmountError };

/**
 * Reads a typed amount in shekels and returns it in agorot.
 *
 * Accepted: "42", "42.5", "42.50", "0.05", ".5", "1250,50" (a comma as the
 * decimal point, as some phone keyboards type it) and "1,250.50" (commas
 * between groups of three digits, as Homi shows amounts). A single comma
 * followed by exactly three digits ("1,250") is read as a thousands
 * separator, the way Homi itself writes ₪1,250.00.
 *
 * Direction marks and a leading ₪ (both come along when an amount is pasted)
 * are ignored.
 *
 * Refused: empty, a minus sign, anything but digits, dots and commas, more
 * than two decimal digits ("0,500" too: it can only mean decimals), zero, and
 * more than ₪9,999,999.99.
 */
export function parseShekels(typed: string): ParsedAmount {
  // Direction marks come along when text is pasted from a Hebrew screen
  // (Homi's own amounts are wrapped in them), and so does the ₪ sign.
  const text = typed
    .replace(/[\u200e\u200f\u061c\u2066-\u2069]/g, "")
    .trim()
    .replace(/^₪/, "")
    .trim();
  if (text === "") return refuse("empty");
  if (/^[-−‐–—－]/.test(text)) return refuse("negative");
  if (!/^[0-9.,]+$/.test(text)) return refuse("not-a-number");

  const split = splitWholeAndDecimals(text);
  if (split === "ambiguous") return refuse("too-many-decimals");
  if (split === null) return refuse("not-a-number");
  const { whole, decimals } = split;

  if (decimals.length > 2) return refuse("too-many-decimals");

  // Leading zeros don't count towards the size check ("0042.50" is ₪42.50).
  const significant = whole.replace(/^0+/, "");
  if (significant.length > 7) return refuse("too-large");

  // At most 7 whole digits and 2 decimal digits: both are small whole numbers,
  // exact in JavaScript, and so is their sum.
  const agorot = Number(significant || "0") * 100 + Number(decimals.padEnd(2, "0"));
  // Both parts are checked to be digits above; this is the last guard that
  // nothing but a whole number is ever saved.
  if (!Number.isSafeInteger(agorot)) return refuse("not-a-number");
  if (agorot === 0) return refuse("zero");
  if (agorot > MAX_AGOROT) return refuse("too-large");
  return { ok: true, agorot };
}

function refuse(error: AmountError): ParsedAmount {
  return { ok: false, error };
}

/**
 * Splits digits, dots and commas into whole shekels and decimal digits.
 * Returns null when they don't form a number, and "ambiguous" for a comma
 * group that starts at zero ("0,500"), which can only have been meant as
 * decimals: three of them, so it's refused rather than read as ₪500.
 */
function splitWholeAndDecimals(
  text: string,
): { whole: string; decimals: string } | null | "ambiguous" {
  const dots = text.split(".").length - 1;
  const commas = text.split(",").length - 1;
  if (dots > 1) return null;

  let wholeWithCommas: string;
  let decimals: string;
  if (dots === 1) {
    // "1,250.50": the dot is the decimal point; commas may group the shekels.
    [wholeWithCommas = "", decimals = ""] = text.split(".");
  } else if (commas === 1 && /,\d{0,2}$/.test(text)) {
    // "1250,50" or "12,5": one comma with at most two digits after it is a
    // decimal comma.
    [wholeWithCommas = "", decimals = ""] = text.split(",");
    if (wholeWithCommas === "" && decimals === "") return null;
    return /^\d*$/.test(wholeWithCommas) ? { whole: wholeWithCommas, decimals } : null;
  } else {
    // No decimal part: any commas group thousands ("1,250", "1,250,000").
    wholeWithCommas = text;
    decimals = "";
  }

  if (wholeWithCommas === "" && decimals === "") return null;
  if (!/^\d*$/.test(decimals)) return null;
  const grouped = /^\d{1,3}(,\d{3})+$/.test(wholeWithCommas);
  if (grouped && wholeWithCommas.startsWith("0")) return "ambiguous";
  const wholeIsValid = /^\d*$/.test(wholeWithCommas) || grouped;
  if (!wholeIsValid) return null;
  return { whole: wholeWithCommas.replaceAll(",", ""), decimals };
}

/**
 * Checks an amount read from the database and returns it as a number of
 * agorot. Postgres `bigint` columns and `sum(...)` arrive as strings or
 * bigints; anything that isn't a whole number JavaScript holds exactly is
 * refused, loudly, instead of being rounded.
 */
export function toAgorot(value: unknown): number {
  if (typeof value === "number") {
    if (Number.isSafeInteger(value)) return value;
  } else if (typeof value === "bigint") {
    const asNumber = Number(value);
    if (Number.isSafeInteger(asNumber) && BigInt(asNumber) === value) return asNumber;
  } else if (typeof value === "string" && /^-?\d+$/.test(value)) {
    const asNumber = Number(value);
    if (Number.isSafeInteger(asNumber)) return asNumber;
  }
  throw new RangeError("toAgorot expects a whole number of agorot");
}

/**
 * An amount as it's put back in a field for editing: plain digits, a dot and
 * two decimal digits only when there are agorot ("1250", "1250.50"). No ₪ and
 * no thousands commas, so `parseShekels` reads it back to the same agorot.
 */
export function amountForTyping(agorot: number): string {
  if (!Number.isSafeInteger(agorot) || agorot < 0) {
    throw new RangeError("amountForTyping expects a whole, non-negative number of agorot");
  }
  const shekels = Math.trunc(agorot / 100);
  const cents = agorot % 100;
  return cents === 0 ? String(shekels) : `${shekels}.${String(cents).padStart(2, "0")}`;
}

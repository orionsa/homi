/**
 * Tidying what people typed in an old sheet (spec 015), so that two ways of
 * writing the same thing count as one.
 */

/** Invisible marks that come along with Hebrew and English text side by side. */
const DIRECTION_MARKS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** One line with single spaces and no invisible marks. */
export const tidy = (text: string): string =>
  text.replace(DIRECTION_MARKS, "").replace(/\s+/g, " ").trim();

/** The same without the quote marks people type in many ways in ש״ח and סה״כ. */
export const withoutQuotes = (text: string): string => tidy(text).replace(/["'`´״׳“”„‘’‚]/g, "");

/** Cut to `length` without leaving half an emoji at the end. */
export const cut = (text: string, length: number): string =>
  text
    .slice(0, length)
    .replace(/[\ud800-\udbff]$/, "")
    .trim();

/** What Homi remembers an old name by: case and extra spaces don't matter (AC-2.1). */
export const nameKey = (text: string): string => cut(tidy(text).toLowerCase(), 200);

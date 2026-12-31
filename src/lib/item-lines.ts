/**
 * Reading a typed or pasted shopping list, one item per line (spec 014,
 * AC-1.4; research R2). Pure, and used on both sides: the add field counts
 * and completes lines with it, and the shopping module reads them again on
 * the server, where the house's own names can still overrule a number
 * (AC-1.5).
 */

/** Everything that ends a line, whichever app the text was copied from. */
const LINE_BREAKS = /\r\n|[\n\r\u0085\u2028\u2029]/;

/**
 * Invisible marks that messaging apps put around Hebrew and English text.
 * Left in, "2" with a mark isn't a number and "milk" with one isn't "milk".
 */
const DIRECTION_MARKS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/**
 * Weights and volumes, without quote marks: a number before one of them is
 * part of the name ("1 kg tomatoes"), not how many. Other words aren't
 * special: "2 packs of rice" is 2 of "packs of rice".
 */
const MEASURES = new Set([
  ...["kg", "kgs", "kilo", "kilos", "kilogram", "kilograms", "g", "gr", "gram", "grams"],
  ...["l", "lt", "liter", "liters", "litre", "litres", "ml"],
  ...["קג", "קילו", "קילוגרם", "ג", "גר", "גרם", "ל", "ליטר", "ליטרים", "מל"],
]);

/** The quote marks people type in ק״ג and מ״ל, and the dot in "kg.". */
const MEASURE_MARKS = /["'`´״׳“”„‘’‚.]/g;

/** A whole number from 1 to 999. */
const COUNT = /^[1-9][0-9]{0,2}$/;

export type ItemLine = {
  name: string;
  /** How many, as typed ("2"), or null when the line doesn't say. */
  quantity: string | null;
};

/** The text's lines that hold something, tidied: no spaces around, single ones inside. */
export function itemLines(text: string): string[] {
  return text
    .split(LINE_BREAKS)
    .map((line) => line.replace(DIRECTION_MARKS, "").replace(/\s+/g, " ").trim())
    .filter((line) => line !== "");
}

/**
 * One tidied line's name and quantity, by its numbers alone: a number that is
 * the last word, else one that is the first word and isn't a weight or volume.
 * Text is stored in reading order, so Hebrew needs no case of its own.
 */
export function readLine(line: string): ItemLine {
  const words = line.split(" ");
  if (words.length < 2) return { name: line, quantity: null };
  const last = words.at(-1)!;
  if (COUNT.test(last)) return { name: words.slice(0, -1).join(" "), quantity: last };
  const [first, second] = words as [string, string];
  if (COUNT.test(first) && !isMeasure(second)) {
    return { name: words.slice(1).join(" "), quantity: first };
  }
  return { name: line, quantity: null };
}

function isMeasure(word: string): boolean {
  return MEASURES.has(word.replace(MEASURE_MARKS, "").toLowerCase());
}

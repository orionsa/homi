import type { ReadRow } from "./read-rows";
import { nameKey, withoutQuotes } from "./text";

/**
 * The names an old sheet used, each once (spec 015, AC-1.8, AC-2.1, AC-2.4,
 * AC-4.1), for the adult to say what they are in Homi. Pure.
 */

export type OldName = {
  key: string;
  /** As it's first written in the sheet; empty for "No category". */
  name: string;
  rows: number;
  /** What its readable amounts add up to, in agorot. */
  sum: number;
};

/** The different old categories, in the sheet's order. Rows with none are one name, the empty one. */
export const oldCategories = (rows: readonly ReadRow[]): OldName[] =>
  grouped(rows.filter((row) => row.kind === "expense" && row.notMoney === null));

/**
 * The different lines of the income tables. Totals are among them, because
 * only the adult knows whether "Total salaries" is the one line to import.
 */
export const incomeLines = (rows: readonly ReadRow[]): OldName[] =>
  grouped(
    rows.filter(
      (row) => row.kind === "income" && (row.notMoney === null || row.notMoney === "total"),
    ),
  );

function grouped(rows: readonly ReadRow[]): OldName[] {
  const names = new Map<string, OldName>();
  for (const row of rows) {
    const known = names.get(row.nameKey) ?? { key: row.nameKey, name: row.name, rows: 0, sum: 0 };
    known.rows += 1;
    if (row.amount.ok) known.sum += row.amount.agorot;
    names.set(row.nameKey, known);
  }
  return [...names.values()];
}

export type MustValue = {
  key: string;
  value: string;
  rows: number;
  /** Null when the value doesn't clearly say which. */
  suggested: boolean | null;
};

/** The different must or nice-to-have values; an empty cell always means must (AC-1.8). */
export function mustValues(rows: readonly ReadRow[]): MustValue[] {
  const values = new Map<string, MustValue>();
  for (const row of rows) {
    if (row.kind !== "expense" || row.notMoney !== null || row.must === "") continue;
    const key = nameKey(row.must);
    const known = values.get(key) ?? {
      key,
      value: row.must,
      rows: 0,
      suggested: suggestMust(row.must),
    };
    known.rows += 1;
    values.set(key, known);
  }
  return [...values.values()];
}

const MUST = [
  ...["הכרחי", "הכרחית", "חובה", "נחוץ", "חיוני", "כן", "צורך"],
  ...["must", "must have", "needed", "need", "necessary", "essential", "required", "yes", "true"],
];
const NICE_TO_HAVE = [
  ...["לא הכרחי", "לא הכרחית", "לא חובה", "לא נחוץ", "לא חיוני", "לא", "מותרות", "רצון", "פינוק"],
  ...["nice to have", "not needed", "not necessary", "not a must", "unnecessary", "optional"],
  ...["luxury", "luxuries", "want", "no", "false"],
];

/** Whether a value means must, where that's clear. */
export function suggestMust(value: string): boolean | null {
  const words = withoutQuotes(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (MUST.includes(words)) return true;
  return NICE_TO_HAVE.includes(words) ? false : null;
}

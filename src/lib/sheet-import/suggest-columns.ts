import type { FoundTable } from "./find-tables";
import { saysTotal } from "./find-tables";
import { readAmount } from "./read-cells";
import { tidy, withoutQuotes } from "./text";
import type { SheetCell } from "./types";

/**
 * What a table probably is and which column holds what (spec 015, AC-1.4;
 * research R5), from titles in Hebrew and English. Only suggestions: the adult
 * can change each of them. Pure.
 */

export const TABLE_KINDS = ["expenses", "income", "skip"] as const;
export type TableKind = (typeof TABLE_KINDS)[number];

/** What a column can hold. `label` is for income; the rest, except `amount`, for expenses. */
export const COLUMN_ROLES = ["date", "amount", "category", "description", "must", "label"] as const;
export type ColumnRole = (typeof COLUMN_ROLES)[number];

/** Each role's column, counted from the table's first, or absent. */
export type Columns = Partial<Record<ColumnRole, number>>;

export type TableAnswer = { kind: TableKind; columns: Columns };

/** The words of a title that mean a role, the surest first. */
const WORDS = {
  date: ["תאריך", "יום", "date", "day"],
  amount: ["סכום", "עלות", "מחיר", "amount", "price", "cost", "sum"],
  category: ["קטגוריה", "category", "תחום", "area", "סעיף", "item"],
  description: ["פירוט", "תיאור", "תאור", "details", "description", "סעיף", "item"],
  must: ["נחיצות", "הגדרה", "הכרחי", "needed", "necessary", "must"],
} as const;

/** More different values than this aren't a choice between must and nice-to-have. */
const MOST_MUST_VALUES = 8;

const isText = (cell: SheetCell) => cell.kind === "text" && !readAmount(cell).ok;
const isAmount = (cell: SheetCell) => cell.kind !== "date" && readAmount(cell).ok;
const isDate = (cell: SheetCell) =>
  cell.kind === "date" ||
  (cell.kind === "number" &&
    Number.isInteger(cell.number) &&
    cell.number! >= 1 &&
    cell.number! <= 31) ||
  (cell.kind === "text" && /^\d{1,4}([./-]\d{1,2}){0,2}([./-]\d{4})?$/.test(tidy(cell.text)));

export function suggestColumns(table: FoundTable): TableAnswer {
  const values = table.titles.map((_, column) =>
    table.rows
      .filter((row) => !row.aboveTitles && !row.cells.some(saysTotal))
      .flatMap((row) => row.cells[column] ?? []),
  );
  /** At least half of what's in the column looks right, so a few odd rows don't hide it. */
  const fits = (column: number, looksRight: (cell: SheetCell) => boolean) => {
    const filled = values[column]!;
    return filled.length > 0 && filled.filter(looksRight).length * 2 >= filled.length;
  };
  const titled = (words: readonly string[], looksRight: (cell: SheetCell) => boolean) => {
    for (const word of words) {
      const column = table.titles.findIndex(
        (title, index) => wordsOf(title).includes(word) && fits(index, looksRight),
      );
      if (column !== -1) return column;
    }
    return undefined;
  };

  const all = table.titles.map((_, column) => column);
  const amounts = all.filter((column) => fits(column, isAmount));
  // Without a clear title, a single column of amounts can only be the amount.
  const amount = titled(WORDS.amount, isAmount) ?? (amounts.length === 1 ? amounts[0] : undefined);
  if (amount === undefined) return { kind: "skip", columns: {} };

  const label = all.find((column) => column !== amount);
  if (all.length === 2 && label !== undefined && fits(label, isText)) {
    return { kind: "income", columns: { label, amount } };
  }
  const mustColumn = titled(WORDS.must, isText);
  const mustValues = new Set(values[mustColumn ?? -1]?.map((cell) => tidy(cell.text)));
  const columns: Columns = {
    date: titled(WORDS.date, isDate),
    amount,
    category: titled(WORDS.category, isText),
    description: titled(WORDS.description, isText),
    must: mustValues.size <= MOST_MUST_VALUES ? mustColumn : undefined,
  };
  return { kind: "expenses", columns: withoutAbsent(columns) };
}

/** Roles without a column are left out, as they're remembered. */
export const withoutAbsent = (columns: Columns): Columns =>
  Object.fromEntries(Object.entries(columns).filter(([, column]) => column !== undefined));

const wordsOf = (title: string): string[] =>
  withoutQuotes(title)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u);

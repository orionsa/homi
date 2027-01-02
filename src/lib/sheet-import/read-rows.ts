import type { Month } from "@/lib/months";

import { saysTotal, type FoundTable, type TableRow } from "./find-tables";
import { dateOrders, readAmount, readDay, type ReadAmount, type ReadDay } from "./read-cells";
import type { TableAnswer } from "./suggest-columns";
import { nameKey, tidy } from "./text";

/**
 * The rows of the tables the adult described (spec 015, research R5), each read
 * once by its columns. What they become depends on the matches, in
 * build-preview.ts. Pure.
 */

export type ImportTable = { table: FoundTable } & TableAnswer;

/** Why a row can't be money to import, whatever the adult matches. */
export type NotMoney = "no-amount" | "zero" | "total";

export type ReadRow = {
  /** The same as long as the table stays where it is. */
  key: string;
  /** Its table's place in the list. */
  table: number;
  /** The row's number in the sheet. */
  number: number;
  kind: "expense" | "income";
  /** What the sheet says in it, cell by cell. */
  says: { title: string; text: string }[];
  amount: ReadAmount;
  day: ReadDay;
  /** The old category, or the income line's label; empty when it has none. */
  name: string;
  /** What the old category or label is matched by. */
  nameKey: string;
  /** The must or nice-to-have value; empty when it has none. */
  must: string;
  description: string;
  /** An amount with nothing beside it, which isn't the table's total. */
  lone: boolean;
  notMoney: NotMoney | null;
};

/** Every row with something in it, of the tables that are expenses or income. */
export function readRows(tables: readonly ImportTable[], month: Month): ReadRow[] {
  return tables.flatMap(({ table, kind, columns }, index) => {
    if (kind === "skip" || columns.amount === undefined) return [];
    const cell = (row: TableRow, column: number | undefined) =>
      column === undefined ? null : (row.cells[column] ?? null);
    const text = (row: TableRow, column: number | undefined) => tidy(cell(row, column)?.text ?? "");
    const isIncome = kind === "income";
    const orders = dateOrders(
      table.rows.map((row) => cell(row, columns.date)),
      month,
    );
    // A drop-down nobody used, or an area merged over empty rows, isn't a row.
    const content = isIncome
      ? [columns.amount, columns.label]
      : [columns.amount, columns.date, columns.description];

    return table.rows
      .filter(
        (row) => row.cells.some(saysTotal) || content.some((each) => cell(row, each) !== null),
      )
      .map((row, place): ReadRow => {
        const amountCell = cell(row, columns.amount);
        const amount = readAmount(amountCell);
        const nothingElse =
          amountCell !== null && row.cells.filter((each) => each !== null).length === 1;
        const isTotal =
          row.cells.some(saysTotal) ||
          // The table's first row: its total, without a word to say so.
          (nothingElse && place === 0 && (amount.ok || amountCell.kind !== "text"));
        // What's above the titles is a heading, unless it has an amount.
        const isHeading = row.aboveTitles && !amount.ok && amount.why === "unreadable";
        const name = text(row, isIncome ? columns.label : columns.category);
        return {
          key: `${table.firstColumn}:${row.number}`,
          table: index,
          number: row.number,
          kind: isIncome ? "income" : "expense",
          says: row.cells.flatMap((each, column) =>
            each === null ? [] : [{ title: table.titles[column] ?? "", text: tidy(each.text) }],
          ),
          amount,
          day: isIncome ? { ok: true, day: 1 } : readDay(cell(row, columns.date), month, orders),
          name,
          nameKey: nameKey(name),
          must: isIncome ? "" : text(row, columns.must),
          description: isIncome ? name : text(row, columns.description),
          lone: nothingElse && !isTotal,
          notMoney: isTotal
            ? "total"
            : isHeading || (!amount.ok && amount.why === "none")
              ? "no-amount"
              : !amount.ok && amount.why === "zero"
                ? "zero"
                : null,
        };
      });
  });
}

import { readAmount } from "./read-cells";
import { nameKey, tidy, withoutQuotes } from "./text";
import type { SheetCell, SheetTab } from "./types";

/**
 * Finding the tables of a tab (spec 015, AC-1.3, AC-1.7; research R5). Simple
 * rules, which the adult can correct on screen. Pure.
 */

/** Where a table is; columns and rows count from 0, and both ends are in it. */
export type TableShape = {
  firstColumn: number;
  lastColumn: number;
  /** Null when the table has no titles. */
  titleRow: number | null;
};

export type TableRow = {
  /** The row's number as the sheet shows it, from 1. */
  number: number;
  /** One per column of the table. A merged area's value is in each row it covers. */
  cells: (SheetCell | null)[];
  /** Above the titles, where some sheets keep the total. */
  aboveTitles: boolean;
};

export type FoundTable = TableShape & {
  /** One per column; empty for a column without a title. */
  titles: string[];
  /** Every row with something in it, except the titles. */
  rows: TableRow[];
};

type Grid = (SheetCell | null)[][];

/** The tab's tables from its first column on; each ends at its own last row. */
export function findTables(tab: SheetTab): FoundTable[] {
  const grid = spreadMerges(tab);
  const width = Math.max(0, ...grid.map((row) => row.length));
  const tables: FoundTable[] = [];
  let first: number | null = null;
  // One past the end, so that the last table is closed too.
  for (let column = 0; column <= width; column += 1) {
    const filled = grid.some((row) => (row[column] ?? null) !== null);
    if (filled) first ??= column;
    else if (first !== null) {
      const span = { firstColumn: first, lastColumn: column - 1 };
      tables.push(tableIn(grid, tab, { ...span, titleRow: findTitleRow(grid, span) }));
      first = null;
    }
  }
  return tables;
}

/** The table the adult described, when Homi found it wrongly. */
export const tableAt = (tab: SheetTab, shape: TableShape): FoundTable =>
  tableIn(spreadMerges(tab), tab, shape);

/** What a table is remembered by: its titles in order, or null when it has none (research R9). */
export function titlesKey(table: FoundTable): string | null {
  const key = table.titles.map(nameKey).join("|");
  return key.replaceAll("|", "") === "" || key.length > 2_000 ? null : key;
}

/** Whether a cell says its row is a total: סה״כ, סך הכל or "Total", in any spelling of the quotes. */
export const saysTotal = (cell: SheetCell | null): boolean =>
  cell?.kind === "text" &&
  /^(סהכ|סך ?הכו?ל|total)(?![\p{L}\p{N}])/iu.test(withoutQuotes(cell.text));

/** A merged area holds its value once; here it's in every row the area covers (AC-1.7). */
function spreadMerges({ rows, merges }: SheetTab): Grid {
  const grid: Grid = rows.map((row) => [...row]);
  for (const { top, bottom, left } of merges) {
    const value = grid[top]?.[left] ?? null;
    if (value === null) continue;
    for (let row = top + 1; row < Math.min(bottom, grid.length); row += 1) {
      while (grid[row]!.length < left) grid[row]!.push(null);
      grid[row]![left] = value;
    }
  }
  return grid;
}

const cellsOf = (
  row: (SheetCell | null)[],
  { firstColumn, lastColumn }: Omit<TableShape, "titleRow">,
) =>
  Array.from(
    { length: lastColumn - firstColumn + 1 },
    (_, index) => row[firstColumn + index] ?? null,
  );

/**
 * The first row with at least two filled cells, passing over a total. If it
 * holds a number, it's already a row of the table, which then has no titles.
 */
function findTitleRow(grid: Grid, span: Omit<TableShape, "titleRow">): number | null {
  for (const [index, row] of grid.entries()) {
    const filled = cellsOf(row, span).filter((cell) => cell !== null);
    if (filled.length < 2 || filled.some(saysTotal)) continue;
    return filled.some((cell) => cell.kind !== "text" || readAmount(cell).ok) ? null : index;
  }
  return null;
}

function tableIn(grid: Grid, tab: SheetTab, shape: TableShape): FoundTable {
  const { titleRow } = shape;
  // Titles merged over two rows take both.
  const titlesEnd =
    titleRow === null
      ? 0
      : Math.max(
          titleRow + 1,
          ...tab.merges
            .filter(
              ({ top, bottom, left }) =>
                top <= titleRow &&
                bottom > titleRow &&
                left >= shape.firstColumn &&
                left <= shape.lastColumn,
            )
            .map(({ bottom }) => bottom),
        );
  const rows = grid.flatMap((row, index): TableRow[] => {
    if (titleRow !== null && index >= titleRow && index < titlesEnd) return [];
    const cells = cellsOf(row, shape);
    if (cells.every((cell) => cell === null)) return [];
    return [{ number: index + 1, cells, aboveTitles: titleRow !== null && index < titleRow }];
  });
  const titles = cellsOf(titleRow === null ? [] : (grid[titleRow] ?? []), shape).map((cell) =>
    tidy(cell?.text ?? ""),
  );
  return { ...shape, titles, rows };
}

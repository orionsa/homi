import { describe, expect, it } from "vitest";

import { ERROR, FIRST_MONTH, shekels, tabOf } from "../../../tests/fakes/old-sheets";
import { findTables, saysTotal, tableAt, titlesKey, type TableRow } from "./find-tables";

const texts = (row: TableRow) => row.cells.map((cell) => cell?.text ?? null);
const text = (value: string) => ({ text: value, kind: "text" }) as const;

describe("finding the tables of a tab", () => {
  it("015 AC-1.3 three tables side by side are found, each ending at its own last row", () => {
    const tables = findTables(FIRST_MONTH);
    expect(
      tables.map(({ firstColumn, lastColumn, titleRow, rows }) => ({
        firstColumn,
        lastColumn,
        titleRow,
        last: rows.at(-1)!.number,
      })),
    ).toEqual([
      { firstColumn: 0, lastColumn: 3, titleRow: 0, last: 7 },
      // Its last two rows hold only a drop-down: they're read, and then ignored as empty.
      { firstColumn: 5, lastColumn: 9, titleRow: 0, last: 9 },
      { firstColumn: 11, lastColumn: 12, titleRow: 0, last: 5 },
    ]);
    expect(tables[1]!.titles).toEqual(["תאריך", "קטגוריה", "פירוט", "נחיצות", "סכום"]);
    expect(texts(tables[2]!.rows[1]!)).toEqual(["משכורת עומר", "₪8,000"]);
  });

  it("015 AC-1.3 a table found wrongly can be given its columns and title row", () => {
    // A column nobody used splits the table, and a second title row isn't a row of it.
    const tab = tabOf([
      ["Our money", null, null, null],
      ["Category", "Who", null, "Amount"],
      ["Food", "Dana", null, 20],
    ]);
    expect(findTables(tab)).toHaveLength(2);
    const table = tableAt(tab, { firstColumn: 0, lastColumn: 3, titleRow: 1 });
    expect(table.titles).toEqual(["Category", "Who", "", "Amount"]);
    expect(table.rows.map(({ number, aboveTitles }) => ({ number, aboveTitles }))).toEqual([
      // Still there, so that a wrong title row can't make a row disappear.
      { number: 1, aboveTitles: true },
      { number: 3, aboveTitles: false },
    ]);
    const untitled = tableAt(tab, { firstColumn: 0, lastColumn: 3, titleRow: null });
    expect(untitled.titles).toEqual(["", "", "", ""]);
    expect(untitled.rows).toHaveLength(3);
  });

  it("015 AC-1.7 a merged area counts for every row beside it", () => {
    const [fixed] = findTables(FIRST_MONTH);
    expect(fixed!.rows.map((row) => row.cells[0]?.text ?? null)).toEqual([
      'סה"כ',
      "דיור",
      "דיור",
      "דיור",
      "תקשורת",
      "תקשורת",
    ]);
  });

  it("an area merged past the last row, and a heading merged over columns, add nothing", () => {
    const tab = tabOf(
      [
        ["Our money", null, null],
        ["Area", "Item", "Amount"],
        ["Home", "Rent", 10],
        [null, "Water", 20],
      ],
      [
        { top: 0, bottom: 1, left: 0, right: 3 },
        { top: 2, bottom: 40, left: 0, right: 1 },
      ],
    );
    const [table] = findTables(tab);
    expect(table!.titleRow).toBe(1);
    expect(table!.rows.map(texts)).toEqual([
      ["Our money", null, null],
      ["Home", "Rent", "10"],
      ["Home", "Water", "20"],
    ]);
  });

  it("finds one simple table, and nothing in an empty tab", () => {
    const simple = tabOf([
      ["Date", "Category", "Amount"],
      [3, "Food", shekels(20)],
    ]);
    expect(findTables(simple)).toMatchObject([{ firstColumn: 0, lastColumn: 2, titleRow: 0 }]);
    expect(findTables({ rows: [], merges: [] })).toEqual([]);
  });

  it("a table without titles has none, and keeps its first row", () => {
    const [table] = findTables(
      tabOf([
        ["Food", "Bread", 20],
        ["Food", "Milk", ERROR],
      ]),
    );
    expect(table).toMatchObject({ titleRow: null, titles: ["", "", ""] });
    expect(table!.rows).toHaveLength(2);
    expect(titlesKey(table!)).toBeNull();
  });

  it("a total above the titles isn't taken for them", () => {
    const [table] = findTables(
      tabOf([
        ["Total", null, 20],
        ["Category", "Details", "Amount"],
        ["Food", "Bread", 20],
      ]),
    );
    expect(table!.titleRow).toBe(1);
    expect(table!.rows[0]).toMatchObject({ number: 1, aboveTitles: true });
  });

  it("titles merged over two rows take both", () => {
    const [table] = findTables(
      tabOf(
        [
          ["Category", "Amount"],
          [null, "in shekels"],
          ["Food", 20],
        ],
        [{ top: 0, bottom: 2, left: 0, right: 1 }],
      ),
    );
    expect(table!.rows.map(({ number }) => number)).toEqual([3]);
  });

  it("knows a total by its first word, with any kind of quote mark", () => {
    for (const total of [
      'סה"כ',
      "סה״כ הכנסות",
      "סה''כ",
      "סהכ",
      "סך הכל",
      "סך הכול:",
      "Total",
      "TOTAL income",
    ]) {
      expect(saysTotal(text(total)), total).toBe(true);
    }
    for (const other of ["Totally Wine", "סהכלה", "Grand total", "Rent", ""]) {
      expect(saysTotal(text(other)), other).toBe(false);
    }
    expect(saysTotal(null)).toBe(false);
  });

  it("remembers a table by its titles, whatever their case and spaces", () => {
    const key = (...titles: string[]) =>
      titlesKey(findTables(tabOf([titles, ["Food", "Milk"]]))[0]!);
    expect(key("Category", "Amount")).toBe("category|amount");
    expect(key(" CATEGORY ", "amount\n")).toBe("category|amount");
  });
});

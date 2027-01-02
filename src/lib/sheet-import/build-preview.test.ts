import { describe, expect, it } from "vitest";

import {
  date,
  FIRST_MONTH,
  PROBLEMS,
  SECOND_MONTH,
  tabOf,
  type Typed,
} from "../../../tests/fakes/old-sheets";
import type { Month } from "@/lib/months";

import { buildPreview, type ImportPreview, type Matches } from "./build-preview";
import { findTables } from "./find-tables";
import { incomeLines, mustValues, oldCategories } from "./old-names";
import { readRows, type ImportTable } from "./read-rows";
import { suggestColumns } from "./suggest-columns";
import type { SheetTab } from "./types";
import {
  applyDecision,
  findUnsure,
  type CategoryTarget,
  type Decision,
  type ImportRepeats,
  type ImportRow,
} from "./unsure";

const NONE: ImportRepeats = { expenses: [], incomes: [] };

/** The tab's tables, as suggested. */
const tablesOf = (tab: SheetTab): ImportTable[] =>
  findTables(tab).map((table) => ({ table, ...suggestColumns(table) }));

/** Every old category is the Homi category of the same name, except the ones given. */
function matchesFor(
  tables: ImportTable[],
  month: Month,
  {
    categories = {},
    incomes = {},
  }: {
    categories?: Record<string, CategoryTarget | "skip">;
    incomes?: Record<string, string | null>;
  } = {},
): Matches {
  const rows = readRows(tables, month);
  return {
    categories: new Map(
      oldCategories(rows).map(({ key }) => [key, categories[key] ?? { id: key || "none" }]),
    ),
    must: new Map(mustValues(rows).map(({ key, suggested }) => [key, suggested ?? true])),
    incomes: new Map(
      incomeLines(rows).flatMap(({ key, name }) =>
        name in incomes ? [[key, { memberId: incomes[name]! }]] : [],
      ),
    ),
  };
}

const problems = (repeats = NONE, decisions: Record<number, Decision> = {}): ImportPreview => {
  const tables = tablesOf(PROBLEMS);
  return buildPreview({
    tables,
    month: "2026-04",
    matches: matchesFor(tables, "2026-04", { categories: { "old loan": "skip" } }),
    repeats,
    decisions: new Map(Object.entries(decisions).map(([row, each]) => [`0:${row}`, each])),
  });
};
const numbers = (rows: ImportRow[]) => rows.map((row) => row.number);
const everywhere = (preview: ImportPreview) => [
  ...preview.expenses,
  ...preview.incomes,
  ...preview.leftOut,
  ...preview.undecided,
];

describe("what will be imported", () => {
  it("015 AC-3.2 each left-out row has its reason", () => {
    const { leftOut } = problems(NONE, { 4: { kind: "leave" } });
    expect(leftOut.map((row) => [row.number, row.out])).toEqual([
      [2, "total"],
      [4, "left-out"],
      [10, "no-amount"],
      [11, "zero"],
      [15, "name-skipped"],
    ]);
  });

  it("015 AC-3.3 totals are left out, and a lone amount lower down is unsure", () => {
    const tables = tablesOf(FIRST_MONTH);
    const preview = buildPreview({
      tables,
      month: "2026-01",
      matches: matchesFor(tables, "2026-01"),
      repeats: NONE,
      decisions: new Map(),
    });
    // The second table's total has no label; it's the table's first row.
    const expenses = preview.leftOut.filter((row) => row.kind === "expense");
    expect(expenses.map((row) => [row.table, row.number, row.out])).toEqual([
      [0, 2, "total"],
      [1, 2, "total"],
    ]);
    expect(problems().undecided.find((row) => row.number === 9)?.reasons).toEqual(["lone"]);

    const total = (label: string) => {
      const table = tablesOf(
        tabOf([
          ["Date", "Details", "Amount"],
          [1, "Lamp", 20],
          [null, label, 20],
        ]),
      );
      return readRows(table, "2026-01").map((row) => row.notMoney);
    };
    for (const label of ['סה"כ', "סה״כ הוצאות", "סך הכל", "Total", "total expenses"]) {
      expect(total(label), label).toEqual([null, "total"]);
    }
    expect(total("Totally new lamp")).toEqual([null, null]);
  });

  it("015 AC-3.6 a long description is shortened and counted", () => {
    const preview = problems();
    const long = preview.expenses.find((row) => row.number === 13);
    expect(long?.description.length).toBeLessThanOrEqual(200);
    expect(long?.shortened).toBe(true);
    expect(preview.shortened).toBe(1);
  });

  it("015 AC-3.7 each expense in Homi marks one row only", () => {
    const tables = tablesOf(
      tabOf([
        ["Date", "Category", "Details", "Amount"],
        ...[1, 2, 3].map((day): Typed[] => [day, "Home", `Lamp ${day}`, 45]),
        [4, "New", "Lamp", 45],
      ]),
    );
    const marked = (count: number, categoryId = "home") =>
      buildPreview({
        tables,
        month: "2026-04",
        matches: matchesFor(tables, "2026-04", { categories: { new: { ref: "n1" } } }),
        repeats: { expenses: [{ categoryId, amount: 4500, count }], incomes: [] },
        decisions: new Map(),
      }).undecided;
    expect(marked(1).map((row) => [row.number, row.reasons])).toEqual([[2, ["repeat"]]]);
    expect(numbers(marked(2))).toEqual([2, 3]);
    // Never more than there are, and never a category that doesn't exist yet.
    expect(numbers(marked(9))).toEqual([2, 3, 4]);
    expect(marked(1, "n1")).toEqual([]);
  });

  it("015 AC-3.7 a salary already in the month is marked, for the same person", () => {
    const tables = tablesOf(FIRST_MONTH);
    const preview = buildPreview({
      tables,
      month: "2026-01",
      matches: matchesFor(tables, "2026-01", {
        incomes: { "משכורת דנה": "dana", "משכורת עומר": null },
      }),
      repeats: {
        expenses: [],
        incomes: [
          { memberId: "dana", amount: 900_000, count: 1 },
          { memberId: "dana", amount: 800_000, count: 1 },
        ],
      },
      decisions: new Map(),
    });
    expect(preview.undecided.map((row) => row.description)).toEqual(["משכורת דנה"]);
    expect(preview.incomes.map((row) => [row.description, row.amount, row.day])).toEqual([
      ["משכורת עומר", 800_000, 1],
    ]);
    expect(
      preview.leftOut
        .filter((row) => row.kind === "income")
        .map((row) => [row.description, row.out]),
    ).toEqual([
      ["סה״כ הכנסות", "total"],
      ["יתרה", "not-ticked"],
    ]);
  });

  it("015 AC-3.8 the sheet's total is compared with the rows", () => {
    const totals = (tab: SheetTab) =>
      buildPreview({
        tables: tablesOf(tab),
        month: "2026-01",
        matches: matchesFor(tablesOf(tab), "2026-01"),
        repeats: NONE,
        decisions: new Map(),
      }).sheetTotals;
    expect(totals(FIRST_MONTH)).toEqual([
      { table: 0, sheet: 238_033, rows: 238_033, differs: false },
      { table: 1, sheet: 78_750, rows: 78_750, differs: false },
    ]);
    expect(totals(PROBLEMS)[0]).toMatchObject({ sheet: 200_000, differs: true });
    // Thirds of a shekel, each rounded to the agora, aren't a difference.
    const thirds = tabOf([
      ["Date", "Details", "Amount"],
      [null, "Total", 1],
      ...[1, 2, 3].map((day): Typed[] => [day, "Part", 1 / 3]),
    ]);
    expect(totals(thirds)).toEqual([{ table: 0, sheet: 100, rows: 99, differs: false }]);
    expect(
      totals(
        tabOf([
          ["Date", "Details", "Amount"],
          [1, "Lamp", 20],
        ]),
      ),
    ).toEqual([]);
  });

  it("adds up what will be imported", () => {
    const tables = tablesOf(SECOND_MONTH);
    const { totals, undecided } = buildPreview({
      tables,
      month: "2026-02",
      matches: matchesFor(tables, "2026-02", { incomes: { "משכורת דנה": null } }),
      repeats: NONE,
      decisions: new Map(),
    });
    expect(undecided).toEqual([]);
    expect(totals).toEqual({ expenses: 283_000, incomes: 910_000, left: 627_000 });
  });
});

describe("the rows Homi isn't sure about", () => {
  it("015 AC-3.9 every kind of unsure row goes to its group", () => {
    const { undecided } = problems({
      expenses: [{ categoryId: "groceries", amount: 4500, count: 1 }],
      incomes: [],
    });
    expect(
      findUnsure(undecided).map((group) => [group.reason, numbers(group.rows), group.canImport]),
    ).toEqual([
      ["unreadable-amount", [4, 12], false],
      ["negative", [5], false],
      ["currency", [6], false],
      ["impossible-day", [7], false],
      ["other-month", [8], true],
      ["lone", [9], true],
      ["repeat", [14], true],
    ]);
    // A row with two reasons is still one row, under the first.
    const both = { ...undecided[0]!, reasons: ["currency", "repeat"] as ImportRow["reasons"] };
    expect(findUnsure([both]).map((group) => group.reason)).toEqual(["currency"]);
  });

  it("015 AC-3.10 an unsure row without a decision is never to import", () => {
    const before = problems();
    expect(numbers(before.expenses)).toEqual([3, 13, 14, 16]);
    expect(numbers(before.undecided)).toEqual([4, 5, 6, 7, 8, 9, 12]);

    const after = problems(NONE, {
      4: { kind: "leave" },
      // Not possible: there's no amount to import.
      5: { kind: "import" },
      8: { kind: "import" },
      // Nothing to decide about a row that isn't unsure, except leaving it or changing it.
      15: { kind: "import" },
    });
    expect(numbers(after.expenses)).toEqual([3, 8, 13, 14, 16]);
    expect(after.expenses.find((row) => row.number === 8)?.day).toBe(20);
    expect(numbers(after.undecided)).toEqual([5, 6, 7, 9, 12]);
    expect(after.leftOut.find((row) => row.number === 15)?.out).toBe("name-skipped");
  });

  it("015 AC-3.9 in a table of a whole year, every row of another month is unsure", () => {
    const months = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0"));
    const year = (days: string[]) => {
      const tables = tablesOf(
        tabOf([
          ["Date", "Category", "Amount"],
          ...months.flatMap((month) =>
            days.map((day): Typed[] => [date(`2026-${month}-${day}`), "Home", 50]),
          ),
        ]),
      );
      return buildPreview({
        tables,
        month: "2026-01",
        matches: matchesFor(tables, "2026-01"),
        repeats: NONE,
        decisions: new Map(),
      });
    };
    const both = year(["01", "20"]);
    expect(both.expenses.map(({ day }) => day)).toEqual([1, 20]);
    expect(findUnsure(both.undecided).map(({ reason, rows }) => [reason, rows.length])).toEqual([
      ["other-month", 22],
    ]);
    // Also when nothing says which way round the dates are.
    expect(year(["01"]).expenses).toHaveLength(1);
  });

  it("015 AC-3.10 a row whose old name has no answer yet isn't to import either", () => {
    const tables = tablesOf(PROBLEMS);
    const preview = buildPreview({
      tables,
      month: "2026-04",
      matches: { categories: new Map(), must: new Map(), incomes: new Map() },
      repeats: NONE,
      decisions: new Map(),
    });
    expect(preview.expenses).toEqual([]);
    expect(preview.undecided).toHaveLength(12);
  });

  it("015 AC-3.11 a correction is checked like any expense", () => {
    const row = problems().undecided.find((each) => each.number === 4)!;
    const values = {
      amount: 5000,
      day: 30,
      category: { id: "groceries" },
      isMust: false,
      memberId: null,
      description: "Bread",
    };
    const correct = (change: Partial<typeof values>, of = row) =>
      applyDecision(of, { kind: "correct", values: { ...values, ...change } }, "2026-04");
    expect(correct({})).toEqual({
      ok: true,
      row: expect.objectContaining({ ...values, reasons: [], out: null }),
    });
    expect(correct({ amount: 0 })).toEqual({ ok: false, error: "amount" });
    expect(correct({ amount: 10.5 })).toEqual({ ok: false, error: "amount" });
    expect(correct({ day: 31 })).toEqual({ ok: false, error: "day" });
    expect(correct({ description: "x".repeat(201) })).toEqual({ ok: false, error: "description" });
    expect(
      applyDecision(row, { kind: "correct", values: { ...values, category: null } }, "2026-04"),
    ).toEqual({ ok: false, error: "category" });
    expect(applyDecision(row, { kind: "import" }, "2026-04")).toEqual({
      ok: false,
      error: "amount",
    });
    const noDay = problems().undecided.find((each) => each.number === 7)!;
    expect(applyDecision(noDay, { kind: "import" }, "2026-04")).toEqual({
      ok: false,
      error: "day",
    });
  });
});

describe("every row of the sheet", () => {
  it.each([
    // Titles aside; the unused drop-downs and the merged areas under them aren't rows.
    ["January", FIRST_MONTH, "2026-01", 16],
    ["February", SECOND_MONTH, "2026-02", 12],
    ["the problems", PROBLEMS, "2026-04", 15],
  ] as const)("015 SC-003 %s: is in exactly one place", (_, tab, month, count) => {
    const tables = tablesOf(tab);
    const preview = buildPreview({
      tables,
      month,
      matches: matchesFor(tables, month),
      repeats: NONE,
      decisions: new Map(),
    });
    const keys = everywhere(preview).map((row) => row.key);
    expect(keys).toHaveLength(count);
    expect(new Set(keys).size).toBe(count);
    for (const row of preview.expenses) {
      expect(row.day).toBeGreaterThanOrEqual(1);
      expect(row.day).toBeLessThanOrEqual(31);
      expect(row.amount).toBeGreaterThan(0);
    }
  });

  it("1,000 rows are read within a second", () => {
    const tab = tabOf([
      ["Date", "Category", "Details", "Must", "Amount"],
      ...Array.from({ length: 1000 }, (_, index): Typed[] => [
        (index % 28) + 1,
        `Category ${index % 20}`,
        `Row ${index}`,
        "Must",
        index + 0.5,
      ]),
    ]);
    const start = performance.now();
    const tables = tablesOf(tab);
    const preview = buildPreview({
      tables,
      month: "2026-01",
      matches: matchesFor(tables, "2026-01"),
      repeats: NONE,
      decisions: new Map(),
    });
    expect(performance.now() - start).toBeLessThan(1000);
    expect(preview.expenses).toHaveLength(1000);
  });
});

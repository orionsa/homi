import { describe, expect, it } from "vitest";

import { importableMonths } from "@/lib/months";

import { FIRST_MONTH, tabOf } from "../../../../../../../tests/fakes/old-sheets";
import {
  chooseColumn,
  chooseKind,
  chooseTab,
  chooseYear,
  columnLetter,
  correctShape,
  firstAnswers,
  importTables,
  monthChosen,
  monthsIn,
  stepShown,
  tableProblem,
  tablesReady,
  withTab,
  wouldLoseByTab,
  type Answers,
} from "./import-answers";

const MONTHS = importableMonths("2026-05-10");
const TABS = [{ id: 0 }, { id: 7 }];
const read = () => withTab(chooseTab(firstAnswers(TABS, "dana"), 7), FIRST_MONTH);

describe("the month and the tab", () => {
  it("015 AC-1.5 the month starts empty, and only months that are over can be chosen", () => {
    const answers = firstAnswers(TABS, "dana");
    expect(monthChosen(answers)).toBeNull();
    expect(monthsIn(MONTHS, 2026)).toEqual([1, 2, 3, 4]);
    expect(monthsIn(MONTHS, 2016)).toEqual([6, 7, 8, 9, 10, 11, 12]);
    expect(monthsIn(MONTHS, null)).toHaveLength(12);
    const june = { ...answers, monthNumber: 6 };
    expect(monthChosen(chooseYear(june, 2025, MONTHS))).toBe("2025-06");
    // June 2026 isn't over: the month has to be chosen again.
    expect(chooseYear(june, 2026, MONTHS)).toMatchObject({ year: 2026, monthNumber: null });
  });

  it("015 AC-1.2 a single tab is already chosen", () => {
    expect(firstAnswers([{ id: 7 }], "dana").tabId).toBe(7);
    expect(firstAnswers(TABS, "dana").tabId).toBeNull();
  });

  it("015 AC-3.5 another tab loses the tables' answers only when there are some", () => {
    const answers = read();
    expect(wouldLoseByTab(answers)).toBe(false);
    const changed = chooseKind(answers, 2, "skip");
    expect(wouldLoseByTab(changed)).toBe(true);
    expect(chooseTab(changed, 7)).toBe(changed);
    expect(chooseTab(changed, 0)).toMatchObject({ tab: null, tables: [], tablesChanged: false });
  });
});

describe("the tables", () => {
  it("015 AC-1.4 the amount and category are needed, the rest is optional", () => {
    const answers = read();
    expect(answers.tables.map(({ kind }) => kind)).toEqual(["expenses", "expenses", "income"]);
    expect(tablesReady(answers)).toBe(true);
    const without = (role: "amount" | "category" | "date" | "must") =>
      tableProblem(chooseColumn(answers, 1, role, null), 1);
    expect(without("amount")).toEqual({ missing: ["amount"], overlaps: null });
    expect(without("category")).toEqual({ missing: ["category"], overlaps: null });
    expect([without("date"), without("must")]).toEqual([null, null]);
    // One column can be both.
    const both = chooseColumn(answers, 1, "description", answers.tables[1]!.columns.category!);
    expect(tableProblem(both, 1)).toBeNull();
    // Something has to be imported.
    const none = [0, 1, 2].reduce((so, index) => chooseKind(so, index, "skip"), answers);
    expect(tablesReady(none)).toBe(false);
  });

  it("015 AC-1.3 a table can be corrected, and then its columns are suggested again", () => {
    // Two tables that touch, so Homi sees one.
    const tab = tabOf([
      ["Notes", "Date", "Category", "Amount", "Who", "Salary"],
      ["x", 1, "Home", 20, "Dana", 900],
    ]);
    const answers = withTab(firstAnswers([{ id: 0 }], "dana"), tab);
    expect(answers.tables).toHaveLength(1);
    const corrected = correctShape(answers, 0, { firstColumn: 1, lastColumn: 3 });
    expect(corrected.tables[0]).toMatchObject({
      firstColumn: 1,
      lastColumn: 3,
      kind: "expenses",
      columns: { date: 0, category: 1, amount: 2 },
    });
    expect(importTables(corrected)[0]?.table.titles).toEqual(["Date", "Category", "Amount"]);
    // The last column never ends up before the first.
    expect(correctShape(corrected, 0, { firstColumn: 5 }).tables[0]).toMatchObject({
      firstColumn: 5,
      lastColumn: 5,
    });
    // The chosen kind stays, with only the columns it can have.
    const income = correctShape(chooseKind(answers, 0, "income"), 0, { firstColumn: 1 });
    expect(income.tables[0]?.kind).toBe("income");
    expect(Object.keys(income.tables[0]!.columns)).not.toContain("category");
  });

  it("015 AC-1.3 columns taken out of a table become a table of their own, so no row is unseen", () => {
    const tab = tabOf([
      ["Date", "Category", "Amount", "Who", "Salary"],
      [1, "Home", 20, "Dana", 900],
    ]);
    const places = (answers: Answers) =>
      answers.tables.map(({ firstColumn, lastColumn }) => [firstColumn, lastColumn]);
    const answers = withTab(firstAnswers([{ id: 0 }], "dana"), tab);
    const split = correctShape(answers, 0, { lastColumn: 2 });
    expect(places(split)).toEqual([
      [0, 2],
      [3, 4],
    ]);
    expect(importTables(split)[1]?.table.titles).toEqual(["Who", "Salary"]);
    expect(new Set(split.tables.map(({ id }) => id)).size).toBe(2);
    // Taken back in, they aren't there twice.
    expect(places(correctShape(split, 0, { lastColumn: 4 }))).toEqual([[0, 4]]);
  });

  it("two tables can't import the same columns", () => {
    const answers = correctShape(read(), 1, { firstColumn: 3 });
    expect(tableProblem(answers, 1)?.overlaps).toBe(0);
    expect(tablesReady(answers)).toBe(false);
    expect(tableProblem(chooseKind(answers, 0, "skip"), 1)?.overlaps ?? null).toBeNull();
  });

  it("names columns as the sheet does", () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnLetter)).toEqual([
      ...["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"],
    ]);
  });
});

it("a step is shown only when the ones before it are answered", () => {
  expect(stepShown(firstAnswers(TABS, "dana"), "tables")).toBe("start");
  const answers = { ...read(), year: 2026, monthNumber: 1 };
  expect(stepShown(answers, "tables")).toBe("tables");
  expect(stepShown(answers, "match")).toBe("match");
  expect(stepShown(chooseColumn(answers, 0, "amount", null), "match")).toBe("tables");
  expect(stepShown(answers, null)).toBe("start");
  expect(stepShown(answers, "nonsense")).toBe("start");
});

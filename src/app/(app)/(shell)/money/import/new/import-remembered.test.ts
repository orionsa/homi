import { describe, expect, it } from "vitest";

import { titlesKey } from "@/lib/sheet-import";

import { FIRST_MONTH, SECOND_MONTH, tabOf } from "../../../../../../../tests/fakes/old-sheets";
import {
  chooseColumn,
  chooseKind,
  firstAnswers,
  importTables,
  correctShape,
  withRemembered,
  withTab,
  type KnownMatch,
} from "./import-answers";
import {
  matchCategory,
  matchIncome,
  matchingOf,
  matchMust,
  type ImportHouse,
} from "./import-matches";

const HOUSE: ImportHouse = {
  me: "dana",
  adults: [{ id: "dana", name: "Dana" }],
  categories: [
    { id: "food", name: "Food", hidden: false, names: ["Food", "דיור"] },
    { id: "home", name: "Home", hidden: false, names: ["Home"] },
  ],
  takenNames: [],
};
const start = firstAnswers([{ id: 7 }], "dana");
const match = (answers: typeof start, house = HOUSE) => matchingOf(answers, "2026-02", house);

describe("remembered answers", () => {
  it("015 AC-6.1 a table with the same titles is filled in and can be changed", () => {
    const first = withTab(start, FIRST_MONTH);
    // Last time the first table's description was left out, and the income table too.
    const layouts = importTables(first).map(({ table, kind, columns }, index) => ({
      titles: titlesKey(table)!,
      kind: index === 2 ? ("skip" as const) : kind,
      columns: index === 0 ? { amount: columns.amount, category: columns.category } : columns,
    }));
    const next = withTab(start, SECOND_MONTH, layouts as never);
    expect(next.tables.map(({ kind, remembered }) => [kind, remembered])).toEqual([
      ["expenses", true],
      ["expenses", true],
      ["skip", true],
    ]);
    expect(next.tables[0]!.columns).toEqual(layouts[0]!.columns);

    const changed = chooseColumn(next, 0, "description", 1);
    expect(changed.tables.map(({ remembered }) => remembered)).toEqual([false, true, true]);
    // Other titles are suggested as usual.
    expect(withTab(start, SECOND_MONTH, []).tables.some(({ remembered }) => remembered)).toBe(
      false,
    );
  });

  it("015 AC-6.1 a table that was corrected is found the same way the next time", () => {
    const month = (day: number) =>
      tabOf([
        ["Our money", "2026", null, null, null],
        ["Date", "Category", "Amount", "Who", "Salary"],
        [day, "Home", 20, "Dana", 900],
      ]);
    const wrong = withTab(start, month(1));
    expect(wrong.tables).toHaveLength(1);
    const row = chooseKind(correctShape(wrong, 0, { titleRow: 1 }), 0, "expenses");
    const right = chooseKind(correctShape(row, 0, { lastColumn: 2 }), 1, "skip");
    const layouts = importTables(right).map(({ table, kind, columns }) => ({
      ...{ titles: titlesKey(table)!, kind, columns },
    }));
    const next = withTab(start, month(2), layouts);
    expect(next.tables).toMatchObject([
      { firstColumn: 0, lastColumn: 2, titleRow: 1, kind: "expenses", remembered: true },
      { firstColumn: 3, lastColumn: 4, titleRow: 1, kind: "skip", remembered: true },
    ]);
    // With a part that wasn't there then, nothing is split: it would be easy to miss.
    expect(withTab(start, month(2), layouts.slice(0, 1)).tables).toHaveLength(1);
  });

  it("015 AC-6.2 a remembered answer comes before an equal name, and after what's chosen now", () => {
    const tab = withTab(start, SECOND_MONTH);
    const fresh = match(tab);
    const housing = fresh.categories.find(({ name }) => name === "דיור")!;
    const [value] = fresh.must;
    const [salary, other] = fresh.incomes;
    expect(housing.source).toBe("equal");

    const known: KnownMatch[] = [
      { kind: "category", oldName: housing.key, to: { id: "home" } },
      { kind: "must", oldName: value!.key, isMust: false },
      { kind: "income", oldName: salary!.key, to: { memberId: null } },
      { kind: "income", oldName: other!.key, to: "skip" },
    ];
    let answers = withRemembered(tab, known);
    const again = match(answers);
    expect(again.categories.find(({ key }) => key === housing.key)).toMatchObject({
      to: { id: "home" },
      source: "remembered",
    });
    expect(again.must[0]).toMatchObject({ isMust: false, remembered: true });
    expect(again.incomes.slice(0, 3)).toMatchObject([
      { to: { memberId: null }, remembered: true },
      { to: null, remembered: true },
      { to: null, remembered: false },
    ]);

    // All of them can be changed, also unticked.
    answers = matchCategory(answers, housing.key, "skip");
    answers = matchMust(answers, value!.key, true);
    answers = matchIncome(answers, salary!.key, null);
    const changed = match(answers);
    expect(changed.categories.find(({ key }) => key === housing.key)).toMatchObject({
      to: "skip",
      source: "chosen",
    });
    expect(changed.must[0]).toMatchObject({ isMust: true, remembered: false });
    expect(changed.incomes[0]).toMatchObject({ to: null, remembered: false });
  });

  it("015 AC-6.2 a name whose category was deleted since has to be matched again", () => {
    const tab = withTab(start, SECOND_MONTH);
    const pets = match(tab).categories.find(({ name }) => name === "חיות מחמד")!;
    const answers = withRemembered(tab, [
      { kind: "category", oldName: pets.key, to: { id: "home" } },
    ]);
    const without = { ...HOUSE, categories: HOUSE.categories.slice(0, 1) };
    const find = (house: ImportHouse) =>
      match(answers, house).categories.find(({ key }) => key === pets.key)!;
    expect(find(HOUSE).source).toBe("remembered");
    expect(find(without)).toMatchObject({ to: null, source: null });
  });
});

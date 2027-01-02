import { describe, expect, it } from "vitest";

import { FIRST_MONTH } from "../../../../../../../tests/fakes/old-sheets";
import { chooseColumn, chooseKind, firstAnswers, withTab } from "./import-answers";
import {
  addCategory,
  matchCategory,
  matchIncome,
  matchingOf,
  matchMust,
  renameCategory,
  type ImportHouse,
} from "./import-matches";

const HOUSE: ImportHouse = {
  me: "dana",
  adults: [
    { id: "dana", name: "Dana" },
    { id: "omer", name: "Omer" },
  ],
  categories: [
    { id: "food", name: "Food out", hidden: false, names: ["אוכל בחוץ", "Food out"] },
    { id: "car", name: "Car", hidden: true, names: ["רכב", "Car"] },
  ],
  takenNames: ["אוכל בחוץ", "food out", "רכב", "car", "housing"],
};
const start = withTab(firstAnswers([{ id: 7 }], "dana"), FIRST_MONTH);
const match = (answers = start, house = HOUSE) => matchingOf(answers, "2026-01", house);
const byName = (name: string, answers = start, house = HOUSE) =>
  match(answers, house).categories.find((old) => old.name === name)!;

describe("old names", () => {
  it("015 AC-2.2 an equal name is matched, others aren't guessed", () => {
    expect(byName("אוכל בחוץ")).toMatchObject({ to: { id: "food" }, source: "equal" });
    // "דלק/רכב" has "רכב" in it, and that's not enough.
    expect(byName("דלק/רכב")).toMatchObject({ to: null, source: null });
    const changed = matchCategory(start, byName("אוכל בחוץ").key, "skip");
    expect(byName("אוכל בחוץ", changed)).toMatchObject({ to: "skip", source: "chosen" });
  });

  it("015 AC-2.3 a name goes to a category, a new one or nowhere, and every name needs an answer", () => {
    const first = match();
    const open = first.categories.filter(({ to }) => to === null);
    expect(first.left).toBe(open.length);
    let answers = start;
    for (const old of open) answers = matchCategory(answers, old.key, { id: "car" });
    expect(match(answers).left).toBe(0);

    // A new one, which two names can share.
    const old = byName("דלק/רכב");
    answers = addCategory(answers, old, "new-1");
    expect(match(answers).newCategories).toEqual([{ ref: "new-1", name: "דלק/רכב" }]);
    answers = matchCategory(answers, open[0]!.key, { ref: "new-1" });
    expect(match(answers).matches.categories.get(open[0]!.key)).toEqual({ ref: "new-1" });
    // Its name has to be free, in either language, also one the house doesn't use.
    for (const [name, problem] of [
      ["Car ", "taken"],
      ["HOUSING", "taken"],
      [" ", "empty"],
      ["Fuel", undefined],
    ] as const) {
      const renamed = match(renameCategory(answers, "new-1", name));
      expect(renamed.nameProblems.get("new-1")).toBe(problem);
      expect(renamed.left).toBe(problem ? 1 : 0);
    }
    // Nobody goes to it any more, so it won't be made.
    const back = matchCategory(matchCategory(answers, old.key, "skip"), open[0]!.key, "skip");
    expect(match(back).newCategories).toEqual([]);
  });

  it("015 AC-2.3 at 24 categories there's no room for a new one", () => {
    const categories = Array.from({ length: 23 }, (_, index) => ({
      ...{ id: `c${index}`, name: `C${index}`, hidden: false, names: [`C${index}`] },
    }));
    const house = { ...HOUSE, categories };
    expect(match(start, house).canAdd).toBe(true);
    const answers = addCategory(start, byName("דלק/רכב", start, house), "new-1");
    expect(match(answers, house).canAdd).toBe(false);
  });

  it("015 AC-2.4 No category is matched like a name, and only by the adult", () => {
    const house = { ...HOUSE, categories: [{ ...HOUSE.categories[0]!, names: [""] }] };
    expect(byName("", start, house)).toMatchObject({ rows: 1, to: null });
    expect(byName("", matchCategory(start, "", { id: "food" }))).toMatchObject({
      to: { id: "food" },
    });
  });

  it("a category that's gone has to be matched again", () => {
    const answers = matchCategory(start, byName("דלק/רכב").key, { id: "car" });
    const house = { ...HOUSE, categories: [HOUSE.categories[0]!] };
    expect(byName("דלק/רכב", answers, house).to).toBeNull();
  });
});

describe("must or nice-to-have, and income", () => {
  it("015 AC-1.8 each value is set once, suggested where it's clear", () => {
    const { must } = match();
    expect(must.map(({ value, isMust }) => [value, isMust])).toEqual([
      ["הכרחי", true],
      ["מותרות", false],
      ["לא הכרחי", false],
    ]);
    const changed = match(matchMust(start, must[1]!.key, true));
    expect(changed.must[1]?.isMust).toBe(true);
    // A column that isn't really must or nice-to-have: nothing's guessed.
    const wrong = match(chooseColumn(start, 1, "must", 2));
    expect(wrong.must.some(({ isMust }) => isMust === null)).toBe(true);
    expect(wrong.left).toBeGreaterThan(match().left);
  });

  it("015 AC-4.1 no income line is ticked at first, and that's an answer too", () => {
    const first = match();
    expect(first.incomes.map(({ name }) => name)).toEqual([
      ...["משכורת דנה", "משכורת עומר", "סה״כ הכנסות", "יתרה"],
    ]);
    expect(first.matches.incomes.size).toBe(0);
    const ticked = matchIncome(start, first.incomes[0]!.key, { memberId: null });
    expect([...match(ticked).matches.incomes.values()]).toEqual([{ memberId: null }]);
    expect(match(matchIncome(ticked, first.incomes[0]!.key, null)).matches.incomes.size).toBe(0);
    expect(match(chooseKind(start, 2, "skip")).incomes).toEqual([]);
  });
});

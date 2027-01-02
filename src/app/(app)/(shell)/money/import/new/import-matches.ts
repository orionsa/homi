import type { Month } from "@/lib/months";
import {
  cut,
  incomeLines,
  mustValues,
  nameKey,
  oldCategories,
  readRows,
  type CategoryTarget,
  type Matches,
  type MustValue,
  type OldName,
  type ReadRow,
} from "@/lib/sheet-import";

import { importTables, type Answers, type NewCategory } from "./import-answers";

/**
 * Step 3 of an import: what each old name of the sheet is in Homi (spec 015,
 * AC-1.8, AC-2.1 to AC-2.4, AC-4.1, AC-4.2). What the adult chose is in the
 * answers; what's matched by itself is worked out here each time. Pure.
 */

/** What the page knows about the house. */
export type ImportHouse = {
  /** The adult who imports. */
  me: string;
  adults: { id: string; name: string }[];
  categories: HouseCategory[];
  /** Names a new category can't have, in lower case: the house's, and every default one's. */
  takenNames: string[];
};
export type HouseCategory = {
  id: string;
  /** As it's shown on this screen. */
  name: string;
  hidden: boolean;
  /** Every name it goes by: its own, or a default one's in both languages. */
  names: string[];
};

/** The house's limit (AC-2.3): each category has a colour of its own. */
export const MAX_CATEGORIES = 24;
/** The longest name a category can have, as finance's own rule. */
export const MAX_CATEGORY_NAME = 30;

/** How an old name got its answer; null while it has none. `remembered`: as in an earlier import. */
export type Source = "chosen" | "remembered" | "equal" | null;
export type CategoryMatch = OldName & { to: CategoryTarget | "skip" | null; source: Source };
export type MustMatch = MustValue & { isMust: boolean | null; remembered: boolean };
export type IncomeMatch = OldName & { to: { memberId: string | null } | null; remembered: boolean };

export type Matching = {
  rows: ReadRow[];
  categories: CategoryMatch[];
  must: MustMatch[];
  incomes: IncomeMatch[];
  /** New categories at least one old name goes to. */
  newCategories: NewCategory[];
  /** What's wrong with a new category's name, by its ref. */
  nameProblems: ReadonlyMap<string, NameProblem>;
  /** Whether the house has room for one more. */
  canAdd: boolean;
  /** How many names and values still need an answer. */
  left: number;
  /** The same answers, for the preview. */
  matches: Matches;
};
export type NameProblem = "empty" | "taken";

export function matchingOf(answers: Answers, month: Month, house: ImportHouse): Matching {
  const rows = readRows(importTables(answers), month);
  const categories = oldCategories(rows).map((old) => categoryMatch(answers, house, old));
  const must = mustValues(rows).map((value) => ({
    ...value,
    isMust:
      answers.must.get(value.key) ?? answers.remembered.must.get(value.key) ?? value.suggested,
    remembered: !answers.must.has(value.key) && answers.remembered.must.has(value.key),
  }));
  const incomes = incomeLines(rows).map((line) => {
    const chosen = answers.incomes.get(line.key);
    const to = chosen ?? answers.remembered.incomes.get(line.key) ?? "skip";
    return {
      ...line,
      to: to === "skip" ? null : to,
      remembered: chosen === undefined && answers.remembered.incomes.has(line.key),
    };
  });

  const used = new Set(
    categories.flatMap(({ to }) => (to !== null && to !== "skip" && "ref" in to ? [to.ref] : [])),
  );
  const newCategories = answers.newCategories.filter(({ ref }) => used.has(ref));
  const nameProblems = new Map(
    newCategories.flatMap((each, index): [string, NameProblem][] => {
      const problem = nameProblem(each, newCategories.slice(0, index), house);
      return problem === null ? [] : [[each.ref, problem]];
    }),
  );
  return {
    rows,
    categories,
    must,
    incomes,
    newCategories,
    nameProblems,
    canAdd: house.categories.length + newCategories.length < MAX_CATEGORIES,
    left:
      categories.filter(({ to }) => to === null).length +
      must.filter(({ isMust }) => isMust === null).length +
      nameProblems.size,
    matches: {
      categories: new Map(categories.flatMap(({ key, to }) => (to === null ? [] : [[key, to]]))),
      must: new Map(must.flatMap(({ key, isMust }) => (isMust === null ? [] : [[key, isMust]]))),
      incomes: new Map(incomes.flatMap(({ key, to }) => (to === null ? [] : [[key, to]]))),
    },
  };
}

function categoryMatch(answers: Answers, house: ImportHouse, old: OldName): CategoryMatch {
  const chosen = answers.categories.get(old.key);
  if (chosen !== undefined && stillThere(chosen, house)) {
    return { ...old, to: chosen, source: "chosen" };
  }
  const before = answers.remembered.categories.get(old.key);
  if (before !== undefined && stillThere(before, house)) {
    return { ...old, to: before, source: "remembered" };
  }
  // Only an equal name is matched by itself (AC-2.2); a row without one never is (AC-2.4).
  const equal =
    old.key === ""
      ? undefined
      : house.categories.find(({ names }) => names.some((name) => nameKey(name) === old.key));
  return equal
    ? { ...old, to: { id: equal.id }, source: "equal" }
    : { ...old, to: null, source: null };
}

const stillThere = (to: CategoryTarget | "skip", house: ImportHouse): boolean =>
  to === "skip" || "ref" in to || house.categories.some(({ id }) => id === to.id);

function nameProblem(
  { name }: NewCategory,
  others: readonly NewCategory[],
  house: ImportHouse,
): NameProblem | null {
  const wanted = name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  if (wanted === "") return "empty";
  const taken =
    house.takenNames.includes(wanted) ||
    others.some((other) => other.name.trim().toLocaleLowerCase() === wanted);
  return taken ? "taken" : null;
}

const changed = <V>(map: ReadonlyMap<string, V>, key: string, value: V) =>
  new Map(map).set(key, value);

/** Says what an old name is. */
export const matchCategory = (
  answers: Answers,
  key: string,
  to: CategoryTarget | "skip",
): Answers => ({ ...answers, categories: changed(answers.categories, key, to) });

/** Gives an old name a new category of its own, called the same until it's renamed (AC-2.3). */
export const addCategory = (answers: Answers, old: OldName, ref: string): Answers => ({
  ...matchCategory(answers, old.key, { ref }),
  newCategories: [...answers.newCategories, { ref, name: cut(old.name, MAX_CATEGORY_NAME) }],
});

export const renameCategory = (answers: Answers, ref: string, name: string): Answers => ({
  ...answers,
  newCategories: answers.newCategories.map((each) =>
    each.ref === ref ? { ref, name: name.slice(0, MAX_CATEGORY_NAME) } : each,
  ),
});

export const matchMust = (answers: Answers, key: string, isMust: boolean): Answers => ({
  ...answers,
  must: changed(answers.must, key, isMust),
});

/** Ticks an income line for a member (or null, the household), or unticks it. */
export const matchIncome = (
  answers: Answers,
  key: string,
  to: { memberId: string | null } | null,
): Answers => ({ ...answers, incomes: changed(answers.incomes, key, to ?? "skip") });

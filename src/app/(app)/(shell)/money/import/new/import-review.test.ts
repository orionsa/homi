import { describe, expect, it } from "vitest";

import type { Correction, ImportRow } from "@/lib/sheet-import";

import { PROBLEMS } from "../../../../../../../tests/fakes/old-sheets";
import {
  chooseMonth,
  chooseTab,
  firstAnswers,
  stepShown,
  withTab,
  wouldLoseByMonth,
  type Answers,
} from "./import-answers";
import { matchCategory, matchingOf, type ImportHouse } from "./import-matches";
import { decide, importAll, leaveAll, reviewOf } from "./import-review";

const HOUSE: ImportHouse = {
  me: "dana",
  adults: [{ id: "dana", name: "Dana" }],
  categories: ["food", "home"].map((id) => ({ id, name: id, hidden: false, names: [id] })),
  takenNames: [],
};
const MONTH = "2026-04";
const NOTHING = { month: MONTH, expenses: [], incomes: [] };

/** Everything matched, and one expense of ₪45 already in Homi. */
const start = (["groceries", "home", "", "old loan"] as const).reduce<Answers>(
  (answers, key) =>
    matchCategory(
      answers,
      key,
      key === "old loan" ? "skip" : { id: key === "home" ? "home" : "food" },
    ),
  {
    ...withTab({ ...firstAnswers([{ id: 7 }], "dana"), year: 2026, monthNumber: 4 }, PROBLEMS),
    repeats: { ...NOTHING, expenses: [{ categoryId: "food", amount: 4500, count: 1 }] },
  },
);
const review = (answers = start, house = HOUSE) =>
  reviewOf(answers, MONTH, house, matchingOf(answers, MONTH, house))!;
const row = (number: number, answers = start) =>
  [...review(answers).rows.values()].find((each) => each.number === number)!;
const values = (of: ImportRow, change: Partial<Correction>): Correction => ({
  ...{ amount: of.amount ?? 1, day: of.day ?? 1, category: of.category, isMust: of.isMust },
  ...{ memberId: null, description: of.description },
  ...change,
});

describe("the review", () => {
  it("015 AC-3.9 unsure rows are grouped by reason, and none has a decision at first", () => {
    const { groups, decisions, preview } = review();
    expect(groups.map(({ reason, rows }) => [reason, rows.map(({ number }) => number)])).toEqual([
      ["unreadable-amount", [4, 12]],
      ["negative", [5]],
      ["currency", [6]],
      ["impossible-day", [7]],
      ["other-month", [8]],
      ["lone", [9]],
      ["repeat", [14]],
    ]);
    expect(decisions.size).toBe(0);
    expect(preview.undecided).toHaveLength(8);
  });

  it("015 AC-3.10 a row is imported, corrected or left out, one by one or as a group", () => {
    const [unreadable, , , , otherMonth] = review().groups;
    let answers = leaveAll(start, unreadable!);
    answers = importAll(answers, review(answers), otherMonth!);
    answers = decide(answers, [row(6)], {
      kind: "correct",
      values: values(row(6), { amount: 11000 }),
    });
    const { decisions, preview } = review(answers);
    expect(decisions.size).toBe(4);
    expect(preview.undecided.map(({ number }) => number)).toEqual([5, 7, 9, 14]);
    expect(preview.expenses.find(({ number }) => number === 6)?.amount).toBe(11000);
    // One that can't be imported as it is stays undecided, whatever is asked.
    const forced = review(decide(start, [row(5)], { kind: "import" }));
    expect(forced.decisions.size).toBe(0);
    // A decision can be taken back.
    expect(review(decide(answers, [row(6)], null)).decisions.size).toBe(3);
  });

  it("015 AC-3.10 importing a whole group keeps the rows already corrected", () => {
    const repeat = review().groups.find(({ reason }) => reason === "repeat")!;
    const corrected = decide(start, repeat.rows, {
      kind: "correct",
      values: values(row(14), { amount: 4600 }),
    });
    expect(
      review(importAll(corrected, review(corrected), repeat)).decisions.get(row(14).key)?.kind,
    ).toBe("correct");
  });

  it("015 AC-3.10 a row that changed since is asked about again", () => {
    const answers = decide(start, [row(8)], { kind: "import" });
    expect(review(answers).decisions.size).toBe(1);
    // Meanwhile something like it was added in Homi: now it may be a repeat too.
    const looked = {
      ...answers,
      repeats: { ...NOTHING, expenses: [{ categoryId: "food", amount: 6200, count: 1 }] },
    };
    expect(review(looked).decisions.size).toBe(0);
    // A correction's category was deleted.
    const home = decide(start, [row(8)], {
      kind: "correct",
      values: values(row(8), { category: { id: "home" } }),
    });
    expect(review(home).decisions.size).toBe(1);
    expect(review(home, { ...HOUSE, categories: [HOUSE.categories[0]!] }).decisions.size).toBe(0);
  });

  it("015 AC-3.5 a correction whose category is gone is asked about again, and keeps the rest", () => {
    // Row 3 isn't unsure by itself.
    const answers = decide(start, [row(3)], {
      kind: "correct",
      values: values(row(3), { amount: 90, category: { id: "home" } }),
    });
    const without = { ...HOUSE, categories: [HOUSE.categories[0]!] };
    const { groups, preview, rows } = review(answers, without);
    expect(groups[0]).toMatchObject({ reason: "category-gone", canImport: false });
    const again = preview.undecided.find(({ number }) => number === 3)!;
    expect(again).toMatchObject({ amount: 90, category: null });
    expect(preview.expenses.map(({ number }) => number)).not.toContain(3);

    const fixed = decide(answers, [rows.get(again.key)!], {
      kind: "correct",
      values: values(again, { category: { id: "food" } }),
    });
    expect(
      review(fixed, without).preview.expenses.find(({ number }) => number === 3),
    ).toMatchObject({ amount: 90, category: { id: "food" } });
  });

  it("015 AC-3.11 a row Homi took for a total can be imported after all", () => {
    const total = row(2);
    expect(total.out).toBe("total");
    const answers = decide(start, [total], {
      kind: "correct",
      values: values(total, { category: { id: "food" } }),
    });
    const { preview } = review(answers);
    expect(preview.expenses.find(({ number }) => number === 2)?.amount).toBe(total.amount);
    expect(preview.leftOut.map(({ number }) => number)).not.toContain(2);
  });

  it("015 AC-3.11 any other row can be corrected or left out", () => {
    const answers = decide(decide(start, [row(13)], { kind: "leave" }), [row(3)], {
      kind: "correct",
      values: values(row(3), { day: 30 }),
    });
    const { preview, rows } = review(answers);
    expect(preview.leftOut.find(({ number }) => number === 13)?.out).toBe("left-out");
    expect(preview.expenses.find(({ number }) => number === 3)?.day).toBe(30);
    // What the row was before stays known.
    expect([...rows.values()].find(({ number }) => number === 3)?.day).toBe(3);
  });
});

it("015 AC-3.5 another month or tab starts the review again, after asking", () => {
  const answers = decide(start, [row(8)], { kind: "import" });
  expect([wouldLoseByMonth(start), wouldLoseByMonth(answers)]).toEqual([false, true]);
  expect(chooseMonth(answers, 4).decisions.size).toBe(1);
  for (const other of [chooseMonth(answers, 3), chooseTab(answers, 1)]) {
    expect(other.decisions.size).toBe(0);
    expect(other.repeats).toBeNull();
  }
});

it("015 AC-3.9 with nothing to review, the preview comes instead", () => {
  const shown = (toReview: number | null, undecided: number, asked = "review") =>
    stepShown(start, asked, { namesLeft: 0, toReview, undecided });
  expect(shown(0, 0)).toBe("preview");
  expect(shown(3, 1, "preview")).toBe("review");
  expect(shown(3, 0, "preview")).toBe("preview");
  expect(shown(null, 0)).toBe("match");
  expect(stepShown(start, "review", { namesLeft: 1, toReview: 3, undecided: 3 })).toBe("match");
});

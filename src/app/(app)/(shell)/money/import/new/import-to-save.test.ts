import { describe, expect, it } from "vitest";

import { importSchema } from "@/modules/finance";

import { FIRST_MONTH } from "../../../../../../../tests/fakes/old-sheets";
import { firstAnswers, withTab, type Answers } from "./import-answers";
import {
  addCategory,
  matchCategory,
  matchIncome,
  matchingOf,
  type ImportHouse,
} from "./import-matches";
import { decide, reviewOf } from "./import-review";
import { importToSave } from "./import-to-save";

const ME = "00000000-0000-4000-8000-000000000001";
const FOOD = "00000000-0000-4000-8000-000000000002";
const HOUSE: ImportHouse = {
  me: ME,
  adults: [{ id: ME, name: "Dana" }],
  categories: [{ id: FOOD, name: "Food", hidden: false, names: ["Food"] }],
  takenNames: ["food"],
};
const MONTH = "2026-01";
const file = { fileId: "a".repeat(44), name: "Old money", tabs: [] };

const matchingIn = (answers: Answers) => matchingOf(answers, MONTH, HOUSE);
const first: Answers = {
  ...withTab({ ...firstAnswers([{ id: 7 }], ME), year: 2026, monthNumber: 1 }, FIRST_MONTH),
  repeats: { month: MONTH, expenses: [], incomes: [] },
};
const fuel = matchingIn(first).categories.find(({ name }) => name === "דלק/רכב")!;
const salary = matchingIn(first).incomes[0]!;
/** Fuel is a new category, the first old name isn't imported, and the rest is food. */
const answers = matchIncome(
  addCategory(
    matchingIn(first).categories.reduce(
      (so, { key }, index) => matchCategory(so, key, index === 0 ? "skip" : { id: FOOD }),
      first,
    ),
    fuel,
    "new-1",
  ),
  salary.key,
  { memberId: ME },
);
const toSave = (of: Answers) => {
  const matching = matchingIn(of);
  const review = reviewOf(of, MONTH, HOUSE, matching)!;
  const id = "00000000-0000-4000-8000-000000000003";
  return { review, sent: importToSave({ id, file, month: MONTH, answers: of, matching, review }) };
};

describe("what's sent to be saved", () => {
  it("015 AC-1.9 is exactly what the preview shows, and finance accepts it", () => {
    const { review, sent } = toSave(answers);
    expect(review.preview.undecided).toEqual([]);
    expect(sent.expenses.map(({ amount, day }) => [amount, day])).toEqual(
      review.preview.expenses.map(({ amount, day }) => [amount, day]),
    );
    expect(sent.incomes).toEqual([{ amount: 900000, memberId: ME, description: "משכורת דנה" }]);
    expect(sent.newCategories).toEqual([{ ref: "new-1", name: "דלק/רכב" }]);
    const { fileId, name, ...rest } = sent;
    expect(
      importSchema.safeParse({ ...rest, spreadsheet: { fileId, name } }).error,
    ).toBeUndefined();
  });

  it("015 AC-2.5 a new category none of the imported rows needs isn't made or remembered", () => {
    const row = toSave(answers).review.preview.expenses.find(({ category }) => "ref" in category!)!;
    const { sent } = toSave(decide(answers, [row], { kind: "leave" }));
    expect(sent.newCategories).toEqual([]);
    expect(JSON.stringify(sent.matches)).not.toContain("new-1");
  });

  it("015 AC-6.2 remembers every answer, also what isn't imported", () => {
    const { sent } = toSave(answers);
    const skipped = sent.matches.filter((match) => "to" in match && match.to === "skip");
    // One category, and the three income lines that weren't ticked.
    expect(skipped.map(({ kind }) => kind)).toEqual(["category", "income", "income", "income"]);
    expect(sent.matches.filter(({ kind }) => kind === "must")).toHaveLength(3);
    expect(sent.layouts.map(({ kind }) => kind)).toEqual(["expenses", "expenses", "income"]);
  });

  it("never sends a row that isn't whole", () => {
    const { review } = toSave(answers);
    const matching = matchingIn(answers);
    const broken = {
      ...review,
      preview: { ...review.preview, expenses: [{ ...review.preview.expenses[0]!, amount: null }] },
    };
    expect(() =>
      importToSave({ id: "x", file, month: MONTH, answers, matching, review: broken }),
    ).toThrow("isn't ready");
  });
});

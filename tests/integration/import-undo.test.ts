import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type Transaction } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn, type Month } from "@/lib/months";
import * as finance from "@/modules/finance";
import { FinanceError, type ImportInput } from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 015, T013 (AC-5.2 to AC-5.4; SC-004; research R8): a whole import is
// undone in one step, and every total is as it would be without it.

const fixtures = new Fixtures();
type MoneyHouse = TestMember & { categories: Record<string, string> };
let house: MoneyHouse;
let partner: TestMember;
let other: MoneyHouse;

const NOW = monthOf(todayIn("Asia/Jerusalem"));
const LAST = addMonths(NOW, -1);
const BEFORE = addMonths(NOW, -2);
const NOT_FOUND = new FinanceError("not-found");

beforeAll(async () => {
  requireSupabaseApi();
  house = await fixtures.moneyHouse("Undo house");
  partner = await fixtures.memberWithLogin(house.houseId, "adult", "Undo partner");
  other = await fixtures.moneyHouse("Other undo house");
});
afterAll(() => fixtures.cleanUp());

const as = <R>(person: TestMember, step: (tx: Transaction) => Promise<R>) =>
  withUserTransaction(person.user, step, fixtures.db);
const undo = (id: string, by: TestMember = house) => as(by, (tx) => finance.undoImport(tx, id));
const deleted = () => as(house, finance.listDeleted);
const importNow = async (id: string) =>
  (await as(house, finance.listImports)).find((each) => each.id === id)!;

/** Imports three expenses and one income into a month. */
async function importInto(month: Month, change: Partial<ImportInput> = {}): Promise<string> {
  const id = change.id ?? randomUUID();
  const row = (amount: number, day: number) => ({
    amount,
    day,
    category: { id: house.categories.supermarket! },
    isMust: true,
    description: `Row ${amount}`,
  });
  await as(house, (tx) =>
    finance.importMoney(tx, {
      id,
      spreadsheet: { fileId: "made-up-spreadsheet-id-0001", name: "Made-up expenses" },
      month,
      payerId: house.memberId,
      newCategories: [],
      expenses: [row(1_001, 1), row(2_002, 2), row(3_003, 28)],
      incomes: [{ amount: 50_005, memberId: house.memberId, description: "Made-up salary" }],
      layouts: [],
      matches: [],
      ...change,
    }),
  );
  return id;
}

/** What's in the house's money of an import, by amount. */
async function rowsOf(importId: string) {
  const expenses = await fixtures.db
    .selectFrom("finance.expenses")
    .select(["id", "amount", "deleted_at"])
    .where("source_id", "=", importId)
    .orderBy("amount")
    .execute();
  const incomes = await fixtures.db
    .selectFrom("finance.income_entries")
    .select(["id", "deleted_at"])
    .where("import_id", "=", importId)
    .execute();
  return { expenses, incomes };
}

/** Every total the app shows: the last three months, and their years. */
const totals = () =>
  as(house, async (tx) => {
    const months = [];
    for (const month of [BEFORE, LAST, NOW]) {
      months.push(await finance.getMonthSummary(tx, month));
      months.push(await finance.listMonthExpenses(tx, month));
      months.push(await finance.listMonthIncome(tx, month));
    }
    const years = [...new Set([BEFORE, NOW].map((month) => Number(month.slice(0, 4))))];
    for (const year of years) months.push(await finance.getYear(tx, year));
    return months;
  });

describe("undoing an import", () => {
  it("015 AC-5.2 undo removes what's left of the import, and every total is as before", async () => {
    await as(house, (tx) =>
      finance.createExpense(tx, {
        amount: 7_777,
        categoryId: house.categories.supermarket!,
        paidOn: `${LAST}-10`,
      }),
    );
    const before = await totals();
    const id = await importInto(LAST);
    const { expenses } = await rowsOf(id);
    // One is moved to this month, and one is deleted by hand.
    await as(house, async (tx) => {
      await finance.updateExpense(tx, expenses[0]!.id, { paidOn: todayIn("Asia/Jerusalem") });
      await finance.deleteExpense(tx, expenses[1]!.id);
    });
    expect(await totals()).not.toEqual(before);
    const byHand = (await rowsOf(id)).expenses[1]!.deleted_at;

    // Any adult can, not only the one who imported.
    await undo(id, partner);
    expect(await totals()).toEqual(before);
    const after = await rowsOf(id);
    expect([...after.expenses, ...after.incomes].every((row) => row.deleted_at !== null)).toBe(
      true,
    );
    // What was deleted by hand is as it was.
    expect(after.expenses[1]!.deleted_at).toEqual(byHand);
    expect(await importNow(id)).toMatchObject({
      undoneAt: expect.any(Date),
      stillThere: { expenses: 0, incomes: 0 },
      changed: 0,
    });
  });

  it("015 AC-5.1 each import is listed with what it brought, who did it and when", async () => {
    const first = await importInto(BEFORE);
    const second = await importInto(LAST, { incomes: [] });
    const list = await as(partner, finance.listImports);
    const at = list.findIndex(({ id }) => id === second);
    expect(list[at + 1]!.id).toBe(first);
    expect(list[at]).toMatchObject({
      spreadsheetName: "Made-up expenses",
      month: LAST,
      expenses: 3,
      incomes: 0,
      importedBy: { name: "Undo house adult", former: false },
      importedAt: expect.any(Date),
      undoneAt: null,
      stillThere: { expenses: 3, incomes: 0 },
      changed: 0,
    });
    await undo(first);
    await undo(second);
  });

  it("015 AC-5.3 changed, tagged and refunded rows are counted and removed", async () => {
    const before = await totals();
    const id = await importInto(LAST);
    expect(await importNow(id)).toMatchObject({ changed: 0 });
    const { expenses, incomes } = await rowsOf(id);
    const [changed, tagged, refunded] = expenses.map((row) => row.id);
    const steps: ((tx: Transaction) => Promise<unknown>)[] = [
      (tx) => finance.updateExpense(tx, changed!, { description: "Changed since" }),
      async (tx) =>
        finance.setExpenseTags(tx, tagged!, [
          await finance.createTag(tx, `Undo ${id.slice(0, 8)}`),
        ]),
      (tx) => finance.addRefund(tx, refunded!, { amount: 500 }),
      (tx) => finance.updateIncomeEntry(tx, incomes[0]!.id, { amount: 60_000 }),
    ];
    for (const [index, step] of steps.entries()) {
      await as(house, step);
      expect(await importNow(id)).toMatchObject({ changed: index + 1 });
    }
    // Two things about the same row count once.
    await as(house, (tx) => finance.updateExpense(tx, tagged!, { amount: 2_500 }));
    expect(await importNow(id)).toMatchObject({
      changed: 4,
      stillThere: { expenses: 3, incomes: 1 },
    });
    await undo(id);
    expect(await totals()).toEqual(before);
  });

  it("015 AC-5.4 an undone import's rows aren't in Recently deleted, and its categories stay", async () => {
    const name = `Undo ${randomUUID().slice(0, 8)}`;
    const id = await importInto(LAST, {
      newCategories: [{ ref: "new", name }],
      expenses: [
        { amount: 1_000, day: 1, category: { ref: "new" }, isMust: true, description: "One" },
        { amount: 2_000, day: 1, category: { ref: "new" }, isMust: true, description: "Two" },
      ],
    });
    const { expenses, incomes } = await rowsOf(id);
    const all = [...expenses, ...incomes].map((row) => row.id);
    // Deleted by hand, and with a deleted refund on the other: listed while the import is there.
    const refund = await as(house, async (tx) => {
      await finance.deleteExpense(tx, expenses[0]!.id);
      await finance.deleteIncomeEntry(tx, incomes[0]!.id);
      const made = await finance.addRefund(tx, expenses[1]!.id, { amount: 100 });
      await finance.deleteRefund(tx, made);
      return made;
    });
    const listed = (await deleted()).map((row) => row.id);
    expect(listed).toEqual(expect.arrayContaining([expenses[0]!.id, incomes[0]!.id, refund]));

    await undo(id);
    const left = (await deleted()).map((row) => row.id);
    for (const gone of [...all, refund]) expect(left).not.toContain(gone);
    const categories = await as(house, (tx) => finance.listCategories(tx));
    expect(categories.map((category) => category.name)).toContain(name);

    // None of them can be brought back by its address either.
    for (const { id: expense } of expenses) {
      await expect(as(house, (tx) => finance.restoreExpense(tx, expense))).rejects.toEqual(
        NOT_FOUND,
      );
    }
    await expect(as(house, (tx) => finance.restoreIncomeEntry(tx, incomes[0]!.id))).rejects.toEqual(
      NOT_FOUND,
    );
    await expect(as(house, (tx) => finance.restoreRefund(tx, refund))).rejects.toEqual(NOT_FOUND);
  });

  it("while an import is there, one deleted row of it can be restored", async () => {
    const id = await importInto(LAST);
    const { expenses, incomes } = await rowsOf(id);
    await as(house, async (tx) => {
      await finance.deleteExpense(tx, expenses[0]!.id);
      await finance.deleteIncomeEntry(tx, incomes[0]!.id);
    });
    await as(house, async (tx) => {
      await finance.restoreExpense(tx, expenses[0]!.id);
      await finance.restoreIncomeEntry(tx, incomes[0]!.id);
    });
    expect(await importNow(id)).toMatchObject({ stillThere: { expenses: 3, incomes: 1 } });
    await undo(id);
  });

  it("another house can't see or undo it, and an unknown one isn't found", async () => {
    const id = await importInto(LAST);
    await expect(undo(id, other)).rejects.toEqual(NOT_FOUND);
    await expect(undo(randomUUID())).rejects.toEqual(NOT_FOUND);
    await expect(undo("not an id")).rejects.toEqual(NOT_FOUND);
    expect(await as(other, finance.listImports)).toEqual([]);
    expect(await importNow(id)).toMatchObject({ undoneAt: null, stillThere: { expenses: 3 } });
    await undo(id);
  });

  it("two undos at once, and one after, undo it once", async () => {
    const id = await importInto(LAST);
    await Promise.all([undo(id), undo(id, partner)]);
    const first = await rowsOf(id);
    const { undoneAt } = await importNow(id);
    await undo(id);
    expect(await rowsOf(id)).toEqual(first);
    expect((await importNow(id)).undoneAt).toEqual(undoneAt);
  });

  it("a restore and an undo at once never leave a row of an undone import", async () => {
    for (let round = 0; round < 5; round += 1) {
      const id = await importInto(LAST);
      const { expenses } = await rowsOf(id);
      await as(house, (tx) => finance.deleteExpense(tx, expenses[0]!.id));
      await Promise.allSettled([
        as(partner, (tx) => finance.restoreExpense(tx, expenses[0]!.id)),
        undo(id),
      ]);
      expect(await importNow(id)).toMatchObject({
        undoneAt: expect.any(Date),
        stillThere: { expenses: 0, incomes: 0 },
      });
    }
  });

  it("sending an import again after it was undone says so, and saves nothing", async () => {
    const id = await importInto(LAST);
    await undo(id);
    await expect(importInto(LAST, { id })).rejects.toEqual(new FinanceError("import-undone"));
    expect(await importNow(id)).toMatchObject({ stillThere: { expenses: 0, incomes: 0 } });
  });

  it("a month imported twice keeps the other import", async () => {
    const first = await importInto(BEFORE);
    const once = await totals();
    const second = await importInto(BEFORE);
    await undo(second);
    expect(await totals()).toEqual(once);
    expect(await importNow(first)).toMatchObject({ undoneAt: null, stillThere: { expenses: 3 } });
    await undo(first);
  });
});

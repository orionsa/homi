import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type Transaction } from "@/lib/db/transaction";
import { addMonths, lastDayOf, monthOf, todayIn } from "@/lib/months";
import * as finance from "@/modules/finance";
import type { ImportInput, ImportMatch } from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 015, T007 (AC-3.7, AC-6.1, AC-6.2; research R7, R9): what's already in
// Homi in the chosen month, and what the house answered before.

const fixtures = new Fixtures();
type MoneyHouse = TestMember & { categories: Record<string, string> };
let house: MoneyHouse;
let other: MoneyHouse;

const LAST = addMonths(monthOf(todayIn("Asia/Jerusalem")), -1);

beforeAll(async () => {
  requireSupabaseApi();
  house = await fixtures.moneyHouse("Answers house");
  other = await fixtures.moneyHouse("Other answers house");
});
afterAll(() => fixtures.cleanUp());

const as = <R>(person: TestMember, step: (tx: Transaction) => Promise<R>) =>
  withUserTransaction(person.user, step, fixtures.db);

const importOf = (by: MoneyHouse, change: Partial<ImportInput> = {}): ImportInput => ({
  id: randomUUID(),
  spreadsheet: { fileId: "made-up-spreadsheet-id-0001", name: "Made up" },
  month: addMonths(LAST, -5),
  payerId: by.memberId,
  newCategories: [],
  expenses: [
    { amount: 100, day: 1, category: { id: by.categories.car! }, isMust: true, description: "" },
  ],
  incomes: [],
  layouts: [],
  matches: [],
  ...change,
});

describe("what's already in Homi", () => {
  it("015 AC-3.7 paid expenses and bill payments count as repeats, estimates don't", async () => {
    const { supermarket, bills, car } = house.categories;
    await as(house, async (tx) => {
      const add = (amount: number, paidOn: string, categoryId = supermarket!) =>
        finance.createExpense(tx, { amount, paidOn, categoryId });
      await add(5000, `${LAST}-01`);
      const refunded = await add(5000, lastDayOf(LAST));
      await finance.addRefund(tx, refunded, { amount: 1000 });
      await add(5000, `${LAST}-02`, car);
      const gone = await add(7000, `${LAST}-02`);
      await finance.deleteExpense(tx, gone);
      // The day before the month.
      await add(5000, lastDayOf(addMonths(LAST, -1)));
      for (const [name, amount] of [
        ["Paid bill", 9000],
        ["Waiting bill", 9500],
      ] as const) {
        const bill = await finance.createBill(tx, {
          name,
          amount,
          categoryId: bills!,
          frequency: "monthly",
          firstDueOn: `${LAST}-10`,
          isFixed: true,
        });
        if (name === "Paid bill") {
          await finance.confirmBillPeriod(tx, bill, LAST, { amount, paidOn: `${LAST}-10` });
        }
      }
      await finance.addOneOffIncome(tx, {
        amount: 800,
        memberId: null,
        receivedOn: `${LAST}-15`,
      });
      await finance.addOneOffIncome(tx, { amount: 800, receivedOn: `${LAST}-16` });
      await finance.addOneOffIncome(tx, { amount: 800, receivedOn: `${LAST}-17` });
    });
    const found = await as(house, (tx) => finance.findImportRepeats(tx, LAST));
    const byKey = (a: object, b: object) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
    expect(found.expenses.sort(byKey)).toEqual(
      [
        { categoryId: supermarket, amount: 5000, count: 2 },
        { categoryId: car, amount: 5000, count: 1 },
        { categoryId: bills, amount: 9000, count: 1 },
      ].sort(byKey),
    );
    expect(found.incomes.sort(byKey)).toEqual(
      [
        { memberId: null, amount: 800, count: 1 },
        { memberId: house.memberId, amount: 800, count: 2 },
      ].sort(byKey),
    );
  });

  it("015 AC-1.5 says when the month was last imported, undone imports left out", async () => {
    const month = addMonths(LAST, -7);
    const last = (person: TestMember) =>
      as(person, async (tx) => (await finance.findImportRepeats(tx, month)).lastImportedAt);
    expect(await last(house)).toBeNull();
    const input = importOf(house, { month });
    await as(house, (tx) => finance.importMoney(tx, input));
    expect(await last(house)).toBeInstanceOf(Date);
    expect(await last(other)).toBeNull();
    await sql`update finance.imports set deleted_at = now() where id = ${input.id}`.execute(
      fixtures.db,
    );
    expect(await last(house)).toBeNull();
  });
});

describe("remembered answers", () => {
  const NAMES = ["pets", "market", "loan", ""].map((oldName) => ({ kind: "category", oldName }));
  const ask = (person: TestMember, names: object[]) =>
    as(person, (tx) => finance.getImportAnswers(tx, { titles: ["date|sum", "unknown"], names }));

  it("015 AC-6.2 a match is remembered for the house, unless its category or member is gone", async () => {
    const partner = await fixtures.memberWithLogin(house.houseId, "adult", "Answers partner");
    const kept = house.categories.supermarket!;
    const matches: ImportMatch[] = [
      { kind: "category", oldName: "market", to: { id: kept } },
      { kind: "category", oldName: "loan", to: "skip" },
      { kind: "category", oldName: "", to: { id: kept } },
      { kind: "must", oldName: "luxury", isMust: false },
      { kind: "income", oldName: "salary", to: { memberId: partner.memberId } },
      { kind: "income", oldName: "interest", to: { memberId: null } },
      { kind: "income", oldName: "balance", to: "skip" },
    ];
    const pets = { kind: "category", oldName: "pets", to: { ref: "n1" } } as const;
    await as(house, (tx) =>
      finance.importMoney(
        tx,
        importOf(house, {
          newCategories: [{ ref: "n1", name: "Animals" }],
          expenses: [{ amount: 1, day: 1, category: { ref: "n1" }, isMust: true, description: "" }],
          layouts: [{ titles: "date|sum", kind: "expenses", columns: { date: 0, amount: 1 } }],
          matches: [pets, ...matches],
        }),
      ),
    );
    const animals = (await as(partner, (tx) => finance.listCategories(tx))).find(
      ({ name }) => name === "Animals",
    )!.id;
    const names = [
      ...NAMES,
      { kind: "must", oldName: "Luxury " },
      ...["salary", "interest", "balance", "never seen"].map((oldName) => ({
        kind: "income",
        oldName,
      })),
    ];
    const sorted = (list: ImportMatch[]) =>
      [...list].sort((a, b) => (`${a.kind}${a.oldName}` < `${b.kind}${b.oldName}` ? -1 : 1));

    // Any adult of the house gets them.
    const before = await ask(partner, names);
    expect(sorted(before.matches)).toEqual(
      sorted([...matches, { kind: "category", oldName: "pets", to: { id: animals } }]),
    );
    expect(before.layouts).toEqual([
      { titles: "date|sum", kind: "expenses", columns: { date: 0, amount: 1 } },
    ]);
    // The same word as another kind of name is another question.
    expect((await ask(house, [{ kind: "income", oldName: "market" }])).matches).toEqual([]);

    await as(house, (tx) => finance.deleteCategory(tx, animals, kept));
    await sql`update identity.members set removed_at = now(), removed_reason = 'removed'
      where id = ${partner.memberId}`.execute(fixtures.db);
    const after = await ask(house, names);
    expect(sorted(after.matches)).toEqual(
      sorted(matches.filter(({ oldName }) => oldName !== "salary")),
    );
  });

  it("015 AC-7.1 another house's money and answers never appear", async () => {
    const answers = await ask(other, [...NAMES, { kind: "must", oldName: "luxury" }]);
    expect(answers).toEqual({ layouts: [], matches: [] });
    const repeats = await as(other, (tx) => finance.findImportRepeats(tx, LAST));
    expect(repeats).toEqual({ expenses: [], incomes: [], lastImportedAt: null });
  });
});

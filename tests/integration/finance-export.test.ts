import type { KyselyPlugin } from "kysely";
import { sql } from "kysely";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { addMonths, monthOf, monthsBetween, todayIn } from "@/lib/months";
import {
  addOneOffIncome,
  createBill,
  createExpense,
  createStore,
  createTag,
  addRefund,
  deleteExpense,
  deleteIncomeEntry,
  FinanceError,
  getMonthsForExport,
  getMonthSummary,
  listCategories,
  type ExportExpense,
  type ExportMonth,
  type MonthsForExport,
} from "@/modules/finance";

import { seedBudgets } from "../../scripts/seed-budgets.ts";
import { seedMoney } from "../../scripts/seed-money.ts";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 011, T003: every month of a house's money at once, for the Google
// Sheets export (getMonthsForExport). The seeded house (seed-money.ts and
// seed-budgets.ts) has over a year of months with refunds, spread bills,
// estimates, expected bills, budgets, tags and stores.

const fixtures = new Fixtures();
const pg = postgres(inject("databaseUrl"), { max: 1, onnotice: () => {} });
type MoneyMember = TestMember & { categories: Record<string, string> };
let seeded: MoneyMember;
let adult: TestMember;
let own: MoneyMember;
let empty: MoneyMember;
let all: MonthsForExport;

const today = todayIn("Asia/Jerusalem");
const T = monthOf(today);
const L = addMonths(T, -1);

const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);
const monthIn = (result: MonthsForExport, month: string): ExportMonth => {
  const found = result.months.find((each) => each.month === month);
  if (!found) throw new Error(`No ${month} in the export`);
  return found;
};
const rowIn = (result: MonthsForExport, month: string, description: string): ExportExpense => {
  const found = monthIn(result, month).expenses.find((row) => row.description === description);
  if (!found) throw new Error(`No "${description}" in ${month}`);
  return found;
};
const sum = (numbers: number[]) => numbers.reduce((total, each) => total + each, 0);

beforeAll(async () => {
  requireSupabaseApi();
  seeded = await fixtures.moneyHouse("Export seeded house");
  adult = await fixtures.memberWithLogin(seeded.houseId, "adult", "Export adult");
  const kidId = await fixtures.kidIn(seeded.houseId, "Export kid");
  const members = { adminId: seeded.memberId, adultId: adult.memberId };
  await pg.begin((tx) => seedMoney(tx, seeded.houseId, { ...members, kidId }, today));
  await pg.begin((tx) => seedBudgets(tx, seeded.houseId, members, today));
  own = await fixtures.moneyHouse("Export own house");
  empty = await fixtures.moneyHouse("Export empty house");
  all = await as(seeded.user, (tx) => getMonthsForExport(tx, { to: T }));
});

afterAll(async () => {
  await fixtures.cleanUp();
  await pg.end();
});

describe("every month of the house's money", () => {
  it("011 AC-2.2 every month's rows add up to Homi's totals to the agora: income, expenses, left, each category, must and nice-to-have", async () => {
    // The seed's year of history, last month and this month at least.
    expect(all.months.length).toBeGreaterThanOrEqual(14);
    for (const { month, expenses, income, totals } of all.months) {
      const inHomi = await as(adult.user, (tx) => getMonthSummary(tx, month));
      expect(totals, month).toEqual(inHomi);

      const finals = (rows: ExportExpense[]) => sum(rows.map((row) => row.final));
      expect(sum(income.map((row) => row.amount)), `${month} income`).toBe(inHomi.income);
      expect(finals(expenses), `${month} expenses`).toBe(inHomi.expenses);
      expect(finals(expenses.filter((row) => row.isMust)), `${month} must`).toBe(inHomi.must);
      expect(finals(expenses.filter((row) => !row.isMust)), `${month} nice`).toBe(
        inHomi.niceToHave,
      );
      expect(finals(expenses.filter((row) => row.status === "expected")), month).toBe(
        inHomi.expected,
      );
      expect(finals(expenses.filter((row) => row.status === "estimate")), month).toBe(
        inHomi.estimated,
      );
      for (const category of inHomi.categories) {
        expect(
          finals(expenses.filter((row) => row.categoryId === category.categoryId)),
          `${month} ${category.categoryId}`,
        ).toBe(category.total);
      }
    }
  });

  it("011 AC-2.3 a refund is in its expense's month, with paid, refunded and final cost", () => {
    // ₪600.00 of last month's ₪2,450.00 flight came back this month.
    const flight = monthIn(all, L).expenses.find((row) => row.refunded > 0);
    expect(flight).toMatchObject({
      paid: 245000,
      refunded: 60000,
      final: 185000,
      status: "real",
      categoryId: seeded.categories.leisure,
    });
    expect(monthIn(all, T).expenses.filter((row) => row.refunded > 0)).toEqual([]);
  });

  it("011 AC-2.4 expected and estimated bills are marked and counted as Homi counts them", () => {
    expect(rowIn(all, T, "Mortgage")).toMatchObject({
      status: "expected",
      paid: 420000,
      refunded: 0,
      final: 420000,
    });
    expect(rowIn(all, T, "Electricity")).toMatchObject({ status: "estimate", final: 45000 });
    expect(monthIn(all, T).totals).toMatchObject({ expected: 420000, estimated: 45000 });
    expect(monthIn(all, T).notYetReal).toBe(465000);
    // Last month's mortgage was paid: a real expense.
    expect(rowIn(all, L, "Mortgage")).toMatchObject({ status: "real", final: 420000 });
  });

  it("011 AC-2.5 a spread bill gives each month its share", () => {
    // The real ₪900.00 electricity bill, over the two months before last month.
    for (const month of [addMonths(L, -2), addMonths(L, -1)]) {
      expect(rowIn(all, month, "Electricity"), month).toMatchObject({
        status: "real",
        paid: 45000,
        final: 45000,
      });
    }
  });

  it("011 AC-2.6 a month's budgets are returned with it", () => {
    const { food_out, supermarket, clothes } = seeded.categories as Record<string, string>;
    // Food out went from ₪800.00 to ₪1,000.00 three months ago.
    expect(monthIn(all, addMonths(T, -4)).budgets[food_out!]).toBe(80000);
    expect(monthIn(all, addMonths(T, -3)).budgets[food_out!]).toBe(100000);
    expect(monthIn(all, T).budgets[supermarket!]).toBe(60000);
    expect(monthIn(all, T).budgets).not.toHaveProperty(clothes!);
    // Supermarket ₪600, food out ₪1,000, bills ₪1,000, subscriptions ₪120.
    expect(monthIn(all, T).budgetTotal).toBe(272000);
  });

  it("011 AC-2.9 the months overall are the months together", () => {
    const { overall, months } = all;
    expect(overall.income).toBe(sum(months.map((each) => each.totals.income)));
    expect(overall.expenses).toBe(sum(months.map((each) => each.totals.expenses)));
    expect(overall.left).toBe(overall.income - overall.expenses);
    expect(overall.notYetReal).toBe(sum(months.map((each) => each.notYetReal)));
  });

  it("the categories come in the house's order, hidden ones included, and the days oldest first", async () => {
    const inHomi = await as(seeded.user, (tx) => listCategories(tx, { includeHidden: true }));
    expect(all.categories).toEqual(inHomi);
    expect(all.categories.some((category) => category.hidden)).toBe(true);
    for (const { month, expenses, income } of all.months) {
      const days = expenses.map((row) => row.date);
      expect(days, month).toEqual([...days].sort());
      const received = income.map((row) => row.date);
      expect(received, month).toEqual([...received].sort());
    }
  });

  it("starts at the house's first month, or later when asked, and ends where asked", async () => {
    expect(all.firstMonth).toBe(all.months[0]!.month);
    expect(all.months.map((each) => each.month)).toEqual(
      Array.from({ length: monthsBetween(all.firstMonth!, T) + 1 }, (_, index) =>
        addMonths(all.firstMonth!, index),
      ),
    );
    const two = await as(seeded.user, (tx) => getMonthsForExport(tx, { from: L, to: T }));
    expect(two.firstMonth).toBe(all.firstMonth);
    expect(two.months).toEqual(all.months.slice(-2));
    const before = await as(seeded.user, (tx) =>
      getMonthsForExport(tx, { from: "1999-01", to: T }),
    );
    expect(before.months).toEqual(all.months);
    await expect(
      as(seeded.user, (tx) => getMonthsForExport(tx, { to: "2027-13" })),
    ).rejects.toThrow();
  });

  it("asks the database the same number of questions for one month as for all", async () => {
    const queriesFor = async (from: string | undefined) => {
      let queries = 0;
      const counting: KyselyPlugin = {
        transformQuery: ({ node }) => {
          queries += 1;
          return node;
        },
        transformResult: async ({ result }) => result,
      };
      await withUserTransaction(
        seeded.user,
        (tx) => getMonthsForExport(tx, { from, to: T }),
        fixtures.db.withPlugin(counting),
      );
      return queries;
    };
    const oneMonth = await queriesFor(T);
    expect(oneMonth).toBeGreaterThan(5);
    expect(await queriesFor(undefined)).toBe(oneMonth);
  });
});

describe("a house of its own", () => {
  const first = addMonths(T, -3);

  it("a row has its payer, method, store and tags, and an unpaid bill its payer and method", async () => {
    const former = await fixtures.memberWithLogin(own.houseId, "adult", "Export former");
    await as(own.user, async (tx) => {
      const [birthday, abroad] = [await createTag(tx, "Birthday"), await createTag(tx, "Abroad")];
      const id = await createExpense(tx, {
        amount: 10010,
        categoryId: own.categories.supermarket!,
        paidOn: `${first}-05`,
        paidBy: former.memberId,
        paymentMethod: "cash",
        description: "=SUM(A1)",
        storeId: await createStore(tx, "Corner shop"),
        tagIds: [birthday, abroad],
      });
      await addRefund(tx, id, { amount: 1005 });
      await createBill(tx, {
        name: "Internet",
        amount: 9990,
        categoryId: own.categories.bills!,
        frequency: "monthly",
        firstDueOn: `${T}-01`,
        isFixed: true,
        paymentMethod: "bank_transfer",
      });
    });
    await sql`
      update identity.members set removed_at = now(), removed_reason = 'removed'
      where id = ${former.memberId}`.execute(fixtures.db);

    const result = await as(own.user, (tx) => getMonthsForExport(tx, { to: T }));
    expect(monthIn(result, first).expenses).toEqual([
      {
        date: `${first}-05`,
        description: "=SUM(A1)",
        isMust: true,
        paid: 10010,
        refunded: 1005,
        final: 9005,
        payer: { name: "Export former", former: true },
        method: "cash",
        store: "Corner shop",
        tags: ["Abroad", "Birthday"],
        status: "real",
        categoryId: own.categories.supermarket,
      },
    ]);
    expect(rowIn(result, T, "Internet")).toMatchObject({
      status: "expected",
      payer: { name: "Export own house adult", former: false },
      method: "bank_transfer",
      store: null,
      tags: [],
    });
  });

  it("011 AC-2.7 a month without money is returned with zero totals", async () => {
    const result = await as(own.user, (tx) => getMonthsForExport(tx, { to: T }));
    expect(result.months.map((each) => each.month)).toEqual([
      first,
      addMonths(first, 1),
      addMonths(first, 2),
      T,
    ]);
    expect(monthIn(result, addMonths(first, 1))).toMatchObject({
      expenses: [],
      income: [],
      notYetReal: 0,
      budgetTotal: null,
      totals: { income: 0, expenses: 0, left: 0, must: 0, niceToHave: 0, categories: [] },
    });
  });

  it("011 AC-2.10 deleted expenses and income aren't returned", async () => {
    const before = await as(own.user, (tx) => getMonthsForExport(tx, { to: T }));
    await as(own.user, async (tx) => {
      const expense = await createExpense(tx, {
        amount: 5000,
        categoryId: own.categories.car!,
        paidOn: `${first}-20`,
        description: "Deleted later",
      });
      const income = await addOneOffIncome(tx, { amount: 7000, memberId: null });
      const during = await getMonthsForExport(tx, { to: T });
      expect(rowIn(during, first, "Deleted later").final).toBe(5000);
      expect(sum(monthIn(during, T).income.map((row) => row.amount))).toBe(7000);
      expect(monthIn(during, T).income[0]).toMatchObject({ member: "household" });
      await deleteExpense(tx, expense);
      await deleteIncomeEntry(tx, income);
    });
    expect(await as(own.user, (tx) => getMonthsForExport(tx, { to: T }))).toEqual(before);
  });

  it("011 AC-1.5 a house without money has no first month and no months", async () => {
    const result = await as(empty.user, (tx) => getMonthsForExport(tx, { to: T }));
    expect(result.firstMonth).toBeNull();
    expect(result.months).toEqual([]);
  });

  it("011 AC-6.1 an outsider and a removed member are refused, and another house gets only its own", async () => {
    const removed = await fixtures.removedMemberWithLogin(seeded.houseId, "Export removed");
    const newcomer = await fixtures.loginWithoutHouse();
    for (const user of [removed.user, newcomer]) {
      await expect(as(user, (tx) => getMonthsForExport(tx, { to: T }))).rejects.toEqual(
        new FinanceError("not-allowed"),
      );
    }
    const theirs = JSON.stringify(await as(own.user, (tx) => getMonthsForExport(tx, { to: T })));
    for (const id of Object.values(seeded.categories)) expect(theirs).not.toContain(id);
  });
});

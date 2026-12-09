import { sql } from "kysely";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn } from "@/lib/months";
import { createExpense, getMonthSummary, listMonthExpenses } from "@/modules/finance";

import { seedMoney } from "../../scripts/seed-money.ts";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 003, T010: the month summary (User Story 2), checked against the
// seeded month of money (scripts/seed-money.ts), whose totals were worked
// out by hand and are written here as plain numbers, not computed.

const fixtures = new Fixtures();
const pg = postgres(inject("databaseUrl"), { max: 1, onnotice: () => {} });
let admin: TestMember & { categories: Record<string, string> };
let adult: TestMember;
let kidId: string;
let empty: TestMember & { categories: Record<string, string> };

const today = todayIn("Asia/Jerusalem");
const T = monthOf(today);
const L = addMonths(T, -1);

const as = <T>(user: SignedInUser, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

const seedHouse = () =>
  pg.begin((tx) =>
    seedMoney(
      tx,
      admin.houseId,
      { adminId: admin.memberId, adultId: adult.memberId, kidId },
      today,
    ),
  );

beforeAll(async () => {
  requireSupabaseApi();
  admin = await fixtures.moneyHouse("Seeded money house");
  adult = await fixtures.memberWithLogin(admin.houseId, "adult", "Seeded adult");
  kidId = await fixtures.kidIn(admin.houseId, "Seeded kid");
  await seedHouse();
  empty = await fixtures.moneyHouse("Summary house");
});

afterAll(async () => {
  await fixtures.cleanUp();
  await pg.end();
});

describe("the seeded month", () => {
  it("SC-002 the seeded months' totals equal the hand-worked numbers", async () => {
    const c = admin.categories;
    const last = await as(admin.user, (tx) => getMonthSummary(tx, L));
    expect(last).toEqual({
      income: 2167300,
      expenses: 910695,
      left: 1256605,
      expected: 0,
      estimated: 45000,
      includesEstimates: true,
      must: 679105,
      niceToHave: 231590,
      categories: [
        { categoryId: c.housing, total: 420000, notYetReal: 0 },
        { categoryId: c.leisure, total: 185000, notYetReal: 0 },
        { categoryId: c.kids_education, total: 90000, notYetReal: 0 },
        { categoryId: c.supermarket, total: 77105, notYetReal: 0 },
        { categoryId: c.bills, total: 45000, notYetReal: 45000 },
        { categoryId: c.car, total: 35000, notYetReal: 0 },
        { categoryId: c.clothes, total: 27990, notYetReal: 0 },
        { categoryId: c.food_out, total: 18600, notYetReal: 0 },
        { categoryId: c.health, total: 12000, notYetReal: 0 },
      ],
    });

    const current = await as(admin.user, (tx) => getMonthSummary(tx, T));
    expect(current).toEqual({
      income: 2167300,
      expenses: 748690,
      left: 1418610,
      expected: 420000,
      estimated: 45000,
      includesEstimates: true,
      must: 544240,
      niceToHave: 204450,
      categories: [
        { categoryId: c.housing, total: 420000, notYetReal: 420000 },
        { categoryId: c.leisure, total: 180000, notYetReal: 0 },
        { categoryId: c.supermarket, total: 51240, notYetReal: 0 },
        { categoryId: c.bills, total: 45000, notYetReal: 45000 },
        { categoryId: c.home_maintenance, total: 23000, notYetReal: 0 },
        { categoryId: c.gifts_events, total: 15000, notYetReal: 0 },
        { categoryId: c.food_out, total: 9450, notYetReal: 0 },
        { categoryId: c.car, total: 5000, notYetReal: 0 },
      ],
    });
  });

  it("running the seed again gives the same data", async () => {
    const count = async () => {
      const { rows } = await sql<{ table: string; n: number; total: string }>`
        select 'expenses' as table, count(*)::int as n, sum(amount)::text as total
          from finance.expenses where house_id = ${admin.houseId}
        union all
        select 'months', count(*)::int, sum(amount - refunded)::text
          from finance.expense_months where house_id = ${admin.houseId} and deleted_at is null
        union all
        select 'income', count(*)::int, sum(amount)::text
          from finance.income_entries where house_id = ${admin.houseId}
        union all
        select 'periods', count(*)::int, null from finance.recurring_periods where house_id = ${admin.houseId}
        union all
        select 'tags', count(*)::int, null from finance.expense_tags where house_id = ${admin.houseId}`.execute(
        fixtures.db,
      );
      return rows;
    };
    const before = await count();
    await seedHouse();
    expect(await count()).toEqual(before);
    expect(before.find((row) => row.table === "expenses")?.n).toBe(17);
  });

  it("003 AC-2.2 a month counts final costs, spread parts and unpaid bills", async () => {
    // The flight's ₪600.00 refund lowers last month (₪2,450.00 → ₪1,850.00), not this one.
    const last = await as(admin.user, (tx) => getMonthSummary(tx, L));
    expect(
      last.categories.find((each) => each.categoryId === admin.categories.leisure)?.total,
    ).toBe(185000);
    // The real electricity bill (₪900.00, spread "before") counts ₪450.00 in
    // each of the two months before last month.
    for (const month of [addMonths(L, -2), addMonths(L, -1)]) {
      const summary = await as(admin.user, (tx) => getMonthSummary(tx, month));
      expect(summary.expenses, month).toBe(45000);
      expect(summary.includesEstimates, month).toBe(false);
    }
    // Next month hasn't begun: no expected or estimated amounts yet, only its real expense.
    const next = await as(admin.user, (tx) => getMonthSummary(tx, addMonths(T, 1)));
    expect(next).toMatchObject({ expenses: 32000, expected: 0, estimated: 0, income: 0 });
  });

  it("003 AC-2.3 a month with estimates says how much and is marked", async () => {
    const current = await as(adult.user, (tx) => getMonthSummary(tx, T));
    expect(current).toMatchObject({ expected: 420000, estimated: 45000, includesEstimates: true });
    const earlier = await as(adult.user, (tx) => getMonthSummary(tx, addMonths(L, -1)));
    expect(earlier).toMatchObject({ expected: 0, estimated: 0, includesEstimates: false });
  });

  it("003 AC-1.5 unpaid bills are listed in the month with their marks", async () => {
    const items = await as(admin.user, (tx) => listMonthExpenses(tx, T));
    const bills = items.filter((item) => item.kind === "bill");
    // Electricity's part here belongs to its payment due next month (spread
    // "before"), so it's listed by that date, first.
    expect(bills).toEqual([
      expect.objectContaining({ description: "Electricity", amount: 45000, status: "estimate" }),
      expect.objectContaining({ description: "Mortgage", amount: 420000, status: "expected" }),
    ]);
    // Newest date first, bills by their due date.
    const dates = items.map((item) => item.paidOn);
    expect(dates).toEqual([...dates].sort().reverse());
    // One category: only its expenses and bills.
    const housing = await as(admin.user, (tx) =>
      listMonthExpenses(tx, T, { categoryId: admin.categories.housing }),
    );
    expect(housing.map((item) => item.description)).toEqual(["Mortgage"]);
  });
});

describe("the summary's rules", () => {
  it("003 AC-2.1 income, expenses and what's left to the agora", async () => {
    const month = "2032-02";
    await sql`
      insert into finance.income_entries (house_id, source, month, received_on, amount)
      values (${empty.houseId}, 'one_off', '2032-02-01', '2032-02-07', 100001)`.execute(
      fixtures.db,
    );
    await as(empty.user, async (tx) => {
      await createExpense(tx, {
        amount: "333.33",
        categoryId: empty.categories.car!,
        paidOn: "2032-02-01",
      });
      await createExpense(tx, {
        amount: "666.67",
        categoryId: empty.categories.car!,
        paidOn: "2032-02-28",
      });
      await createExpense(tx, {
        amount: "0.02",
        categoryId: empty.categories.other!,
        paidOn: "2032-02-14",
      });
    });
    const summary = await as(empty.user, (tx) => getMonthSummary(tx, month));
    expect(summary).toMatchObject({ income: 100001, expenses: 100002, left: -1 });

    // A month with no income: what's left is negative, never hidden.
    await as(empty.user, (tx) =>
      createExpense(tx, { amount: "10", categoryId: empty.categories.car!, paidOn: "2032-03-05" }),
    );
    expect(await as(empty.user, (tx) => getMonthSummary(tx, "2032-03"))).toMatchObject({
      income: 0,
      expenses: 1000,
      left: -1000,
    });
  });

  it("003 AC-2.4 by category adds up to the expenses, largest first, ties in the house's order", async () => {
    const month = "2032-05";
    await as(empty.user, async (tx) => {
      // Car and Housing tie at ₪50.00: Housing comes first in the house's order.
      await createExpense(tx, {
        amount: 5000,
        categoryId: empty.categories.car!,
        paidOn: "2032-05-01",
      });
      await createExpense(tx, {
        amount: 5000,
        categoryId: empty.categories.housing!,
        paidOn: "2032-05-02",
      });
      await createExpense(tx, {
        amount: 7000,
        categoryId: empty.categories.other!,
        paidOn: "2032-05-03",
      });
    });
    const summary = await as(empty.user, (tx) => getMonthSummary(tx, month));
    expect(summary.categories.map((each) => each.categoryId)).toEqual([
      empty.categories.other,
      empty.categories.housing,
      empty.categories.car,
    ]);
    expect(summary.categories.reduce((sum, each) => sum + each.total, 0)).toBe(summary.expenses);

    for (const month of [L, T]) {
      const seeded = await as(admin.user, (tx) => getMonthSummary(tx, month));
      expect(
        seeded.categories.reduce((sum, each) => sum + each.total, 0),
        month,
      ).toBe(seeded.expenses);
    }
  });

  it("003 AC-2.5 must and nice-to-have add up to the expenses", async () => {
    const month = "2032-07";
    await as(empty.user, async (tx) => {
      await createExpense(tx, {
        amount: 1234,
        categoryId: empty.categories.car!,
        paidOn: "2032-07-01",
      });
      await createExpense(tx, {
        amount: 4321,
        categoryId: empty.categories.leisure!,
        isMust: false,
        paidOn: "2032-07-02",
      });
    });
    const summary = await as(empty.user, (tx) => getMonthSummary(tx, month));
    expect(summary).toMatchObject({ must: 1234, niceToHave: 4321, expenses: 5555 });
    for (const month of [L, T]) {
      const seeded = await as(admin.user, (tx) => getMonthSummary(tx, month));
      expect(seeded.must + seeded.niceToHave, month).toBe(seeded.expenses);
    }
  });
});

import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn } from "@/lib/months";
import {
  addRefund,
  createBill,
  createExpense,
  createShoppingExpenses,
  createStore,
  createTag,
  getBudgetProgress,
  getCategoryHistory,
  getDashboard,
  getMonthSummary,
  getYear,
  listTagTotals,
  skipBillPeriod,
} from "@/modules/finance";

import { seedMoney } from "../../scripts/seed-money.ts";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 009, T004: the dashboard's numbers (getDashboard, getBudgetProgress,
// listTagTotals, stores and upcoming large expenses). The seeded house
// (scripts/seed-money.ts) has a refunded flight, a spread electricity bill
// with an estimate and an expected mortgage; its month totals were worked
// out by hand for spec 003 and are written here as plain numbers.

const fixtures = new Fixtures();
const pg = postgres(inject("databaseUrl"), { max: 1, onnotice: () => {} });
type MoneyMember = TestMember & { categories: Record<string, string> };
let seeded: MoneyMember;
let other: MoneyMember;
let shops: MoneyMember;
let bills: MoneyMember;
let compared: MoneyMember;

const today = todayIn("Asia/Jerusalem");
const T = monthOf(today);
const L = addMonths(T, -1);

const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

/** A budget row written directly, as setBudget (T005) will write it. */
async function budget(
  house: MoneyMember,
  categoryId: string,
  startsOn: string,
  amount: number | null,
) {
  await sql`
    insert into finance.budgets (house_id, category_id, starts_on, amount)
    values (${house.houseId}, ${categoryId}, ${`${startsOn}-01`}::date, ${amount})`.execute(
    fixtures.db,
  );
}

beforeAll(async () => {
  requireSupabaseApi();
  seeded = await fixtures.moneyHouse("Dashboard seeded house");
  const adult = await fixtures.memberWithLogin(seeded.houseId, "adult", "Dashboard adult");
  const kidId = await fixtures.kidIn(seeded.houseId, "Dashboard kid");
  await pg.begin((tx) =>
    seedMoney(
      tx,
      seeded.houseId,
      { adminId: seeded.memberId, adultId: adult.memberId, kidId },
      today,
    ),
  );
  const c = seeded.categories;
  // This month: Food out ₪94.50 of ₪80 (over), Bills ₪450 estimated of ₪500
  // (90%), Supermarket ₪512.40 of ₪600 (85%), Leisure (hidden) ₪1,800 of
  // ₪2,000 (90%). Food out was ₪100 until this month.
  await budget(seeded, c.food_out!, addMonths(T, -2), 10000);
  await budget(seeded, c.food_out!, T, 8000);
  await budget(seeded, c.bills!, L, 50000);
  await budget(seeded, c.supermarket!, L, 60000);
  await budget(seeded, c.leisure!, T, 200000);
  await sql`update finance.categories set hidden = true where id = ${c.leisure!}`.execute(
    fixtures.db,
  );
  // A deleted category's budget is ignored.
  const gone = randomUUID();
  await sql`
    insert into finance.categories (id, house_id, name, emoji, color, sort_order, deleted_at)
    values (${gone}, ${seeded.houseId}, 'Gone', '🗑️', 1, 50, now())`.execute(fixtures.db);
  await budget(seeded, gone, L, 100);

  other = await fixtures.moneyHouse("Dashboard other house");
  shops = await fixtures.moneyHouse("Dashboard shops house");
  bills = await fixtures.moneyHouse("Dashboard bills house");

  // T014: Food out ₪690 in November 2032, ₪500 in October 2033 and ₪930 in
  // November 2033, with ₪600 of Gifts new in November 2033.
  compared = await fixtures.moneyHouse("Dashboard compare house");
  await as(compared.user, async (tx) => {
    const c = compared.categories;
    for (const [paidOn, categoryId, amount] of [
      ["2032-11-05", c.food_out!, 69000],
      ["2033-10-05", c.food_out!, 50000],
      ["2033-11-05", c.food_out!, 93000],
      ["2033-11-20", c.gifts_events!, 60000],
    ] as const) {
      await createExpense(tx, { amount, categoryId, paidOn });
    }
  });
});

afterAll(async () => {
  await fixtures.cleanUp();
  await pg.end();
});

describe("the dashboard's numbers", () => {
  it("009 AC-3.2 the dashboard's tiles equal spec 003's month totals to the agora", async () => {
    for (const month of [L, T]) {
      const dashboard = await as(seeded.user, (tx) => getDashboard(tx, month));
      const summary = await as(seeded.user, (tx) => getMonthSummary(tx, month));
      expect(dashboard.summary, month).toEqual(summary);
      // The trend's last month is the picked month, with the same figures.
      expect(dashboard.trend).toHaveLength(12);
      expect(dashboard.trend.at(-1)).toEqual({
        month,
        totals: {
          income: summary.income,
          expenses: summary.expenses,
          notYetReal: summary.expected + summary.estimated,
          left: summary.left,
        },
      });
    }
    // The hand-worked numbers of spec 003's seeded months.
    const current = await as(seeded.user, (tx) => getDashboard(tx, T));
    expect(current.summary).toMatchObject({
      income: 2167300,
      expenses: 748690,
      left: 1418610,
      expected: 420000,
      estimated: 45000,
    });
    expect(current.isCurrentMonth).toBe(true);
    const last = await as(seeded.user, (tx) => getDashboard(tx, L));
    expect(last.summary).toMatchObject({ expenses: 910695, left: 1256605, estimated: 45000 });
    expect(last.isCurrentMonth).toBe(false);
    // The trend of last month ends at last month and matches this month's trend.
    expect(current.trend.slice(0, 11)).toEqual(last.trend.slice(1));
  });

  it("009 AC-3.5 the trend has 12 months, empty before the house's first data", async () => {
    const dashboard = await as(seeded.user, (tx) => getDashboard(tx, addMonths(T, 3)));
    expect(dashboard.trend.map((each) => each.month)).toEqual(
      Array.from({ length: 12 }, (_, index) => addMonths(T, index - 8)),
    );
    const firstWithData = dashboard.range.first!;
    for (const each of dashboard.trend) {
      if (each.month < firstWithData) expect(each.totals, each.month).toBeNull();
      else expect(each.totals, each.month).not.toBeNull();
    }
    expect(dashboard.trend[0]!.totals).toBeNull();
  });
});

describe("budgets on the dashboard", () => {
  it("009 AC-4.1 budgets are listed largest percentage first", async () => {
    const c = seeded.categories;
    const { budgets } = await as(seeded.user, (tx) => getDashboard(tx, T));
    // Bills and Leisure are both at exactly 90%: Bills comes first in the house's order.
    expect(budgets.rows.map((row) => [row.categoryId, row.percent, row.tone])).toEqual([
      [c.food_out, 118, "over"],
      [c.bills, 90, "warning"],
      [c.leisure, 90, "warning"],
      [c.supermarket, 85, "warning"],
    ]);
    // A hidden category keeps its budget (AC-1.5); a deleted one isn't listed.
    expect(budgets.rows.find((row) => row.categoryId === c.leisure)?.hidden).toBe(true);
    expect(budgets.rows.filter((row) => row.hidden)).toHaveLength(1);
  });

  it("009 AC-4.2 a budget bar's spent amount equals the category's month total", async () => {
    const { budgets, summary } = await as(seeded.user, (tx) => getDashboard(tx, T));
    for (const row of budgets.rows) {
      const category = summary.categories.find((each) => each.categoryId === row.categoryId);
      expect(row.spent, row.categoryId).toBe(category?.total ?? 0);
      expect(row.notYetReal, row.categoryId).toBe(category?.notYetReal ?? 0);
    }
    // Bills' ₪450 is all estimated, drawn hatched.
    const billsRow = budgets.rows.find((row) => row.categoryId === seeded.categories.bills);
    expect(billsRow).toMatchObject({ spent: 45000, notYetReal: 45000, budget: 50000 });
    // getBudgetProgress (used by Today) answers the same.
    expect(await as(seeded.user, (tx) => getBudgetProgress(tx, T))).toEqual(budgets);
  });

  it("009 AC-4.4 the total line sums budgeted categories only", async () => {
    const { budgets } = await as(seeded.user, (tx) => getDashboard(tx, T));
    expect(budgets.total).toEqual({
      spent: 9450 + 45000 + 180000 + 51240,
      budget: 8000 + 50000 + 200000 + 60000,
    });
    // A month before any budget: no rows and no total.
    const early = await as(seeded.user, (tx) => getBudgetProgress(tx, addMonths(T, -6)));
    expect(early).toEqual({ rows: [], total: null });
  });

  it("009 AC-4.6 a past month uses the budget that applied then", async () => {
    const c = seeded.categories;
    const { budgets } = await as(seeded.user, (tx) => getDashboard(tx, L));
    // Last month Food out still had ₪100 (186%), then Supermarket 128% and
    // Bills 90%; Leisure had no budget yet.
    expect(budgets.rows.map((row) => [row.categoryId, row.budget, row.spent])).toEqual([
      [c.food_out, 10000, 18600],
      [c.supermarket, 60000, 77105],
      [c.bills, 50000, 45000],
    ]);
    expect(budgets.rows.some((row) => row.categoryId === c.leisure)).toBe(false);
  });
});

describe("stores and tags", () => {
  const month = "2034-03";

  beforeAll(async () => {
    const c = shops.categories;
    await as(shops.user, async (tx) => {
      const shufersal = await createStore(tx, "Shufersal");
      const ikea = await createStore(tx, "IKEA");
      const trip = (mustAmount: number, notMustAmount: number) =>
        createShoppingExpenses(tx, {
          tripId: randomUUID(),
          mustAmount,
          notMustAmount,
          categoryId: c.supermarket!,
          storeId: shufersal,
          paidBy: shops.memberId,
          paidOn: "2034-03-10",
        });
      // Two trips: ₪100 + ₪20 and ₪50.01.
      await trip(10000, 2000);
      await trip(5001, 0);
      // A manual expense at the same store: in its spending, not its average.
      await createExpense(tx, {
        amount: 3000,
        categoryId: c.supermarket!,
        paidOn: "2034-03-12",
        storeId: shufersal,
      });
      await createExpense(tx, {
        amount: 50000,
        categoryId: c.home_maintenance!,
        paidOn: "2034-03-20",
        storeId: ikea,
      });
      // Another month's trip doesn't count in March.
      await createShoppingExpenses(tx, {
        tripId: randomUUID(),
        mustAmount: 7000,
        notMustAmount: 0,
        categoryId: c.supermarket!,
        storeId: shufersal,
        paidBy: shops.memberId,
        paidOn: "2034-04-02",
      });

      // Tags: Greece across two months with a refund, Empty with nothing, Old archived.
      const greece = await createTag(tx, "Greece");
      await createTag(tx, "Empty");
      const old = await createTag(tx, "Old");
      const flight = await createExpense(tx, {
        amount: 10000,
        categoryId: c.leisure!,
        paidOn: "2034-02-01",
        tagIds: [greece, old],
      });
      await createExpense(tx, {
        amount: 5000,
        categoryId: c.leisure!,
        paidOn: "2034-05-01",
        tagIds: [greece],
      });
      await addRefund(tx, flight, { amount: 1000, receivedOn: "2034-06-01" });
      await sql`update finance.tags set archived_at = now() where id = ${old}`.execute(tx);
    });
  });

  it("009 AC-5.1 stores are listed by spending, largest first", async () => {
    const { stores } = await as(shops.user, (tx) => getDashboard(tx, month));
    expect(stores.map((store) => [store.name, store.spent])).toEqual([
      ["IKEA", 50000],
      ["Shufersal", 10000 + 2000 + 5001 + 3000],
    ]);
    // A month with no store spending has none.
    expect((await as(shops.user, (tx) => getDashboard(tx, "2034-01"))).stores).toEqual([]);
  });

  it("009 AC-5.2 a store's average counts only its trips' expenses", async () => {
    const { stores } = await as(shops.user, (tx) => getDashboard(tx, month));
    // (₪120 + ₪50.01) ÷ 2 = ₪85.005, to the nearest agora ₪85.01.
    expect(stores.find((store) => store.name === "Shufersal")).toMatchObject({
      trips: 2,
      averagePerTrip: 8501,
    });
    expect(stores.find((store) => store.name === "IKEA")).toMatchObject({
      trips: 0,
      averagePerTrip: null,
    });
  });

  it("009 AC-5.3 tags show all-time totals and leave out archived tags", async () => {
    const { tags } = await as(shops.user, (tx) => getDashboard(tx, month));
    expect(tags.map((tag) => [tag.name, tag.total])).toEqual([
      ["Greece", 10000 + 5000 - 1000],
      ["Empty", 0],
    ]);
    expect(await as(shops.user, (tx) => listTagTotals(tx))).toEqual(tags);
  });
});

describe("upcoming large expenses", () => {
  let insurance: string;
  let arnona: string;

  beforeAll(async () => {
    const c = bills.categories;
    const due = (month: string) => `${month}-10`;
    await as(bills.user, async (tx) => {
      const bill = (input: Record<string, unknown>) =>
        createBill(tx, { categoryId: c.bills!, isFixed: true, ...input });
      insurance = await bill({
        name: "Insurance",
        amount: 240000,
        frequency: "yearly",
        firstDueOn: due(addMonths(T, 2)),
      });
      arnona = await bill({
        name: "Arnona",
        amount: 90000,
        frequency: "bimonthly",
        counting: "paid_month",
        firstDueOn: due(addMonths(T, 1)),
      });
      await bill({
        name: "Water",
        amount: 15000,
        frequency: "bimonthly",
        isFixed: false,
        firstDueOn: due(addMonths(T, 3)),
      });
      await bill({
        name: "Rent",
        amount: 500000,
        frequency: "monthly",
        firstDueOn: due(addMonths(T, 1)),
      });
      await bill({
        name: "Car licence",
        amount: 120000,
        frequency: "yearly",
        firstDueOn: due(addMonths(T, 4)),
      });
      await bill({
        name: "Old gym",
        amount: 30000,
        frequency: "yearly",
        firstDueOn: due(addMonths(T, -10)),
        endsOn: `${addMonths(T, 1)}-01`,
      });
    });
  });

  it("009 AC-6.1 upcoming lists yearly and every-2-months payments in the next 3 months, soonest first", async () => {
    const { upcoming } = await as(bills.user, (tx) => getDashboard(tx, T));
    expect(upcoming).toEqual([
      { billId: arnona, name: "Arnona", dueMonth: addMonths(T, 1), amount: 90000, estimate: false },
      {
        billId: insurance,
        name: "Insurance",
        dueMonth: addMonths(T, 2),
        amount: 240000,
        estimate: false,
      },
      { billId: arnona, name: "Arnona", dueMonth: addMonths(T, 3), amount: 90000, estimate: false },
      expect.objectContaining({
        name: "Water",
        dueMonth: addMonths(T, 3),
        amount: 15000,
        estimate: true,
      }),
    ]);
  });

  it("009 AC-6.2 an ended bill or a skipped payment isn't listed", async () => {
    await as(bills.user, (tx) => skipBillPeriod(tx, arnona, addMonths(T, 1)));
    const { upcoming } = await as(bills.user, (tx) => getDashboard(tx, T));
    expect(upcoming.map((each) => [each.name, each.dueMonth])).toEqual([
      ["Insurance", addMonths(T, 2)],
      ["Arnona", addMonths(T, 3)],
      ["Water", addMonths(T, 3)],
    ]);
    expect(upcoming.some((each) => each.name === "Old gym")).toBe(false);
  });

  it("009 AC-6.3 a past month has no upcoming list", async () => {
    expect((await as(bills.user, (tx) => getDashboard(tx, L))).upcoming).toEqual([]);
    expect((await as(bills.user, (tx) => getDashboard(tx, addMonths(T, 1)))).upcoming).toEqual([]);
  });
});

describe("only the house's own data", () => {
  it("009 AC-8.2 the dashboard reads only the caller's house", async () => {
    const dashboard = await as(other.user, (tx) => getDashboard(tx, T));
    expect(dashboard.summary).toMatchObject({ income: 0, expenses: 0, categories: [] });
    expect(dashboard.budgets).toEqual({ rows: [], total: null });
    expect(dashboard.stores).toEqual([]);
    expect(dashboard.tags).toEqual([]);
    expect(dashboard.upcoming).toEqual([]);
    expect(dashboard.range).toEqual({ first: null, last: T });
    expect(dashboard.trend.every((each) => each.totals === null)).toBe(true);
    // Nothing of the seeded house: none of its categories, budgets or tags.
    const seededIds = new Set(Object.values(seeded.categories));
    expect(dashboard.summary.categories.some((each) => seededIds.has(each.categoryId))).toBe(false);
    expect(
      (await as(other.user, (tx) => getBudgetProgress(tx, T))).rows.some((row) =>
        seededIds.has(row.categoryId),
      ),
    ).toBe(false);
  });

  it("the month picker's range runs from the first month with data to the last", async () => {
    const { range } = await as(shops.user, (tx) => getDashboard(tx, "2034-03"));
    expect(range).toEqual({ first: "2034-02", last: "2034-05" });
  });
});

describe("compared with (T014)", () => {
  it("009 AC-9.2 same month last year compares with 12 months earlier", async () => {
    const c = compared.categories;
    const byMonth = await as(compared.user, (tx) => getDashboard(tx, "2033-11"));
    expect(byMonth.compare).toBe("month");
    expect(byMonth.comparison).toMatchObject({
      other: "2033-10",
      expenses: { picked: 153000, other: 50000, change: 103000 },
    });
    const byYear = await as(compared.user, (tx) => getDashboard(tx, "2033-11", "year"));
    expect(byYear.compare).toBe("year");
    expect(byYear.comparison).toEqual({
      other: "2032-11",
      expenses: { picked: 153000, other: 69000, change: 84000 },
      estimatesIn: [],
      categories: [
        { categoryId: c.gifts_events!, picked: 60000, other: 0, change: 60000, percent: "new" },
        { categoryId: c.food_out!, picked: 93000, other: 69000, change: 24000, percent: 35 },
      ],
    });
  });

  it("009 AC-9.4 a month before the house's data has nothing to compare with", async () => {
    // A year back from this month is before the seeded house's first data.
    const dashboard = await as(seeded.user, (tx) => getDashboard(tx, T, "year"));
    expect(dashboard.comparison).toBeNull();
    // So is the month before the compare house's first month.
    const first = await as(compared.user, (tx) => getDashboard(tx, "2032-11"));
    expect(first.comparison).toBeNull();
    // Anything other than "month" or "year" is refused.
    await expect(as(seeded.user, (tx) => getDashboard(tx, T, "week"))).rejects.toThrow();
  });

  it("009 AC-9.5 the comparison uses full totals and names the month with estimates", async () => {
    const dashboard = await as(seeded.user, (tx) => getDashboard(tx, T));
    // Both seeded months have the electricity estimate; this month also the
    // expected mortgage, which counts in the full total.
    expect(dashboard.comparison!.other).toBe(L);
    expect(dashboard.comparison!.estimatesIn).toEqual(["picked", "other"]);
    expect(dashboard.comparison!.expenses).toEqual({
      picked: 748690,
      other: 910695,
      change: 748690 - 910695,
    });
  });

  it("009 AC-9.6 every compared figure equals the two months' dashboard figures", async () => {
    const dashboard = await as(seeded.user, (tx) => getDashboard(tx, T));
    const last = await as(seeded.user, (tx) => getDashboard(tx, L));
    const totalIn = (summary: typeof dashboard.summary, id: string) =>
      summary.categories.find((each) => each.categoryId === id)?.total ?? 0;
    const comparison = dashboard.comparison!;
    expect(comparison.expenses.picked).toBe(dashboard.summary.expenses);
    expect(comparison.expenses.other).toBe(last.summary.expenses);
    const ids = new Set([
      ...dashboard.summary.categories.map((each) => each.categoryId),
      ...last.summary.categories.map((each) => each.categoryId),
    ]);
    expect(comparison.categories.map((row) => row.categoryId).sort()).toEqual([...ids].sort());
    for (const row of comparison.categories) {
      expect(row.picked, row.categoryId).toBe(totalIn(dashboard.summary, row.categoryId));
      expect(row.other, row.categoryId).toBe(totalIn(last.summary, row.categoryId));
      expect(row.change).toBe(row.picked - row.other);
    }
    // Largest change in shekels first.
    const sizes = comparison.categories.map((row) => Math.abs(row.change));
    expect([...sizes].sort((a, b) => b - a)).toEqual(sizes);
  });
});

describe("a category over time (T015)", () => {
  it("009 AC-10.1 each month's column equals that month's category total", async () => {
    const c = seeded.categories;
    const history = await as(seeded.user, (tx) => getCategoryHistory(tx, c.bills!, T));
    expect(history.months).toHaveLength(12);
    expect(history.months.at(-1)!.month).toBe(T);
    for (const each of history.months) {
      const dashboard = await as(seeded.user, (tx) => getDashboard(tx, each.month));
      const slice = dashboard.summary.categories.find((row) => row.categoryId === c.bills!);
      const hasData = dashboard.trend.at(-1)!.totals !== null;
      expect(each.total, each.month).toBe(hasData ? (slice?.total ?? 0) : null);
      expect(each.notYetReal, each.month).toBe(slice?.notYetReal ?? 0);
    }
    // This month's Bills is the ₪450 electricity estimate, all of it hatched.
    expect(history.months.at(-1)).toMatchObject({ total: 45000, notYetReal: 45000 });
  });

  it("009 AC-10.2 the budget line follows the budget that applied each month", async () => {
    const c = seeded.categories;
    const history = await as(seeded.user, (tx) => getCategoryHistory(tx, c.food_out!, T));
    const budgetOf = (month: string) => history.months.find((each) => each.month === month)!.budget;
    expect(budgetOf(addMonths(T, -3))).toBeNull();
    expect(budgetOf(addMonths(T, -2))).toBe(10000);
    expect(budgetOf(L)).toBe(10000);
    expect(budgetOf(T)).toBe(8000);
  });

  it("009 AC-10.3 the average counts only months with data", async () => {
    const c = seeded.categories;
    // Three months ahead: the 12 months run past this month.
    const history = await as(seeded.user, (tx) =>
      getCategoryHistory(tx, c.supermarket!, addMonths(T, 3)),
    );
    const counted = history.months.filter((each) => each.total !== null && each.month <= T);
    expect(counted.length).toBeGreaterThan(0);
    expect(counted.length).toBeLessThan(12);
    const sum = counted.reduce((total, each) => total + each.total!, 0);
    expect(history.average).toBe(Math.round(sum / counted.length));
    expect(history.total).toBe(
      history.months.reduce((total, each) => total + (each.total ?? 0), 0),
    );
    // A house with no data has no average.
    const empty = await as(other.user, (tx) => getCategoryHistory(tx, other.categories.car!, T));
    expect(empty.average).toBeNull();
    expect(empty.total).toBe(0);
    expect(empty.months.every((each) => each.total === null)).toBe(true);
  });

  it("009 AC-10.5 a hidden category's page works and a deleted one's is not found", async () => {
    const c = seeded.categories;
    // Leisure is hidden in the seeded house, with a ₪2,000 budget this month.
    const hidden = await as(seeded.user, (tx) => getCategoryHistory(tx, c.leisure!, T));
    expect(hidden.hidden).toBe(true);
    expect(hidden.months.at(-1)).toMatchObject({ total: 180000, budget: 200000 });

    const deleted = randomUUID();
    await sql`
      insert into finance.categories (id, house_id, name, emoji, color, sort_order, deleted_at)
      values (${deleted}, ${seeded.houseId}, 'Deleted', '🗑️', 1, 60, now())`.execute(fixtures.db);
    for (const id of [deleted, other.categories.car!, randomUUID(), "not-an-id"]) {
      await expect(
        as(seeded.user, (tx) => getCategoryHistory(tx, id, T)),
        id,
      ).rejects.toMatchObject({ code: "not-found" });
    }
  });
});

describe("the year (T017)", () => {
  /** The sum of each month's dashboard figures, for the months that have data. */
  async function sumOfMonths(member: MoneyMember, year: number) {
    const sum = {
      income: 0,
      expenses: 0,
      left: 0,
      expected: 0,
      estimated: 0,
      must: 0,
      niceToHave: 0,
    };
    for (let number = 1; number <= 12; number += 1) {
      const month = `${year}-${String(number).padStart(2, "0")}`;
      const dashboard = await as(member.user, (tx) => getDashboard(tx, month));
      if (dashboard.trend.at(-1)!.totals === null) continue;
      for (const key of Object.keys(sum) as (keyof typeof sum)[])
        sum[key] += dashboard.summary[key];
    }
    return sum;
  }

  it("009 AC-12.2 the year's totals equal the sum of its months' dashboard figures", async () => {
    for (const [member, year] of [
      [seeded, Number(T.slice(0, 4))],
      [seeded, Number(T.slice(0, 4)) - 1],
      [compared, 2033],
    ] as const) {
      const view = await as(member.user, (tx) => getYear(tx, year));
      const sum = await sumOfMonths(member, year);
      expect(view.year).toBe(year);
      expect(view.months.map((each) => each.month)).toEqual(
        Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`),
      );
      expect(view.totals, String(year)).toMatchObject({
        income: sum.income,
        expenses: sum.expenses,
        left: sum.left,
        expected: sum.expected,
        estimated: sum.estimated,
      });
    }
    // The compare house's 2033: ₪500 in October, ₪1,530 in November.
    const plain = await as(compared.user, (tx) => getYear(tx, 2033));
    expect(plain.totals).toMatchObject({ income: 0, expenses: 203000, left: -203000 });
    // Before its first month and after its last, months are gaps.
    expect(plain.months.find((each) => each.month === "2033-01")!.totals).toBeNull();
    expect(plain.months.find((each) => each.month === "2033-12")!.totals).toBeNull();
    expect(plain.range).toEqual({ first: 2032, last: 2033 });
    // Category averages are over months with data so far: none yet in 2033.
    expect(plain.categories.map((row) => [row.total, row.average])).toEqual([
      [143000, null],
      [60000, null],
    ]);
  });

  it("009 AC-12.5 the year's must and nice-to-have equal the sum of its months'", async () => {
    const year = Number(T.slice(0, 4));
    const view = await as(seeded.user, (tx) => getYear(tx, year));
    const sum = await sumOfMonths(seeded, year);
    expect(view.totals.must).toBe(sum.must);
    expect(view.totals.niceToHave).toBe(sum.niceToHave);
    expect(view.totals.must + view.totals.niceToHave).toBe(view.totals.expenses);
    // Each category's year total is the sum of its months' slices.
    for (const row of view.categories) {
      let total = 0;
      for (const each of view.months) {
        if (each.totals === null) continue;
        const dashboard = await as(seeded.user, (tx) => getDashboard(tx, each.month));
        total +=
          dashboard.summary.categories.find((slice) => slice.categoryId === row.categoryId)
            ?.total ?? 0;
      }
      expect(row.total, row.categoryId).toBe(total);
    }
    // Only the caller's house: another house's year is empty.
    const empty = await as(other.user, (tx) => getYear(tx, year));
    expect(empty.categories).toEqual([]);
    expect(empty.months.every((each) => each.totals === null)).toBe(true);
  });
});

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { createDb } from "@/lib/db/client";
import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn } from "@/lib/months";
import {
  addRefund,
  confirmBillPeriod,
  createBill,
  createExpense,
  deleteExpense,
  deleteRefund,
  FinanceError,
  getExpense,
  getMonthSummary,
  getRefund,
  listDeleted,
  restoreExpense,
  restoreRefund,
  updateExpense,
  updateRefund,
} from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 003, T018: refunds (User Story 5; research R3), as the app calls them.

const fixtures = new Fixtures();
const secondPhone = createDb({ connectionString: inject("databaseUrl") });
let adult: TestMember & { categories: Record<string, string> };
let other: TestMember & { categories: Record<string, string> };

const today = todayIn("Asia/Jerusalem");
const T = monthOf(today);
const L = addMonths(T, -1);

const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

/** Each month an expense counts in, with its part and its share of refunds. */
async function monthRows(expenseId: string) {
  const { rows } = await sql<{ month: string; amount: string; refunded: string }>`
    select to_char(month, 'YYYY-MM') as month, amount::text, refunded::text
    from finance.expense_months where expense_id = ${expenseId} and deleted_at is null
    order by month`.execute(fixtures.db);
  return rows.map((row) => [row.month, Number(row.amount), Number(row.refunded)]);
}

const flight = () =>
  as(adult.user, (tx) =>
    createExpense(tx, {
      amount: 300000,
      categoryId: adult.categories.leisure!,
      isMust: false,
      paidOn: `${L}-05`,
      description: "Flight",
    }),
  );

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Refunds house");
  other = await fixtures.moneyHouse("Other refunds house");
});

afterAll(async () => {
  await fixtures.cleanUp();
  await secondPhone.destroy();
});

describe("adding a refund", () => {
  it("003 AC-5.1 a refund is saved with amount, date and description", async () => {
    const expenseId = await flight();
    const id = await as(adult.user, (tx) =>
      addRefund(tx, expenseId, { amount: "600", receivedOn: `${T}-02`, description: "One seat" }),
    );
    expect(await as(adult.user, (tx) => getRefund(tx, id))).toMatchObject({
      expenseId,
      amount: 60000,
      receivedOn: `${T}-02`,
      description: "One seat",
      maxAmount: 300000,
    });
    // By default, today.
    const second = await as(adult.user, (tx) => addRefund(tx, expenseId, { amount: 100 }));
    expect((await as(adult.user, (tx) => getRefund(tx, second))).receivedOn).toBe(today);
  });

  it("003 AC-5.2 a refund over what's left is refused with the remaining amount", async () => {
    const expenseId = await flight();
    await as(adult.user, (tx) => addRefund(tx, expenseId, { amount: 250000 }));
    await expect(
      as(adult.user, (tx) => addRefund(tx, expenseId, { amount: 50001 })),
    ).rejects.toEqual(new FinanceError("refund-too-large", 50000));
    await as(adult.user, (tx) => addRefund(tx, expenseId, { amount: 50000 }));

    // Two refunds at once from two phones: only one fits.
    const other = await flight();
    const results = await Promise.allSettled([
      withUserTransaction(
        adult.user,
        (tx) => addRefund(tx, other, { amount: 200000 }),
        fixtures.db,
      ),
      withUserTransaction(
        adult.user,
        (tx) => addRefund(tx, other, { amount: 200000 }),
        secondPhone,
      ),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const refused = results.find((result) => result.status === "rejected");
    expect((refused as PromiseRejectedResult).reason).toEqual(
      new FinanceError("refund-too-large", 100000),
    );
  });
});

describe("what a refund lowers", () => {
  it("003 AC-5.3 a refund lowers its expense's months, not its own", async () => {
    const house = await fixtures.moneyHouse("Refund months house");
    const expenseId = await as(house.user, (tx) =>
      createExpense(tx, {
        amount: 300000,
        categoryId: house.categories.leisure!,
        paidOn: `${L}-05`,
      }),
    );
    await as(house.user, (tx) =>
      addRefund(tx, expenseId, { amount: 300000, receivedOn: `${T}-01` }),
    );
    expect((await as(house.user, (tx) => getMonthSummary(tx, L))).expenses).toBe(0);
    expect((await as(house.user, (tx) => getMonthSummary(tx, T))).expenses).toBe(0);

    // Spread over 3 months (₪1.00 each), ₪2.00 refunded: ₪0.67, ₪0.67, ₪0.66.
    const billId = await as(house.user, (tx) =>
      createBill(tx, {
        name: "Three months",
        amount: 300,
        categoryId: house.categories.bills,
        frequency: "bimonthly",
        firstDueOn: `${T}-01`,
        isFixed: false,
      }),
    );
    const { expenseId: spread } = await as(house.user, (tx) =>
      confirmBillPeriod(tx, billId, T, {
        amount: 300,
        coversFrom: addMonths(T, -3),
        coversMonths: 3,
      }),
    );
    await as(house.user, (tx) => addRefund(tx, spread, { amount: 200 }));
    expect(await monthRows(spread)).toEqual([
      [addMonths(T, -3), 100, 67],
      [addMonths(T, -2), 100, 67],
      [addMonths(T, -1), 100, 66],
    ]);
  });

  it("003 AC-5.4 a refund follows its expense's category, must and tags", async () => {
    const house = await fixtures.moneyHouse("Refund follows house");
    const expenseId = await as(house.user, (tx) =>
      createExpense(tx, { amount: 10000, categoryId: house.categories.car!, paidOn: `${L}-05` }),
    );
    await as(house.user, (tx) => addRefund(tx, expenseId, { amount: 4000 }));
    await as(house.user, (tx) =>
      updateExpense(tx, expenseId, { categoryId: house.categories.health!, isMust: false }),
    );
    const summary = await as(house.user, (tx) => getMonthSummary(tx, L));
    expect(summary.categories).toEqual([
      { categoryId: house.categories.health, total: 6000, notYetReal: 0 },
    ]);
    expect(summary).toMatchObject({ must: 0, niceToHave: 6000 });
  });

  it("003 AC-5.5 paid, refunded and final cost", async () => {
    const expenseId = await flight();
    await as(adult.user, (tx) => addRefund(tx, expenseId, { amount: 60000 }));
    await as(adult.user, (tx) => addRefund(tx, expenseId, { amount: 1 }));
    const expense = await as(adult.user, (tx) => getExpense(tx, expenseId));
    expect(expense).toMatchObject({ amount: 300000, refunded: 60001, finalCost: 239999 });
    expect(expense.refunds.map((refund) => refund.amount)).toEqual([60000, 1]);
  });

  it("003 AC-5.6 the amount can't go below the refunds", async () => {
    const expenseId = await flight();
    await as(adult.user, (tx) => addRefund(tx, expenseId, { amount: 100000 }));
    await expect(
      as(adult.user, (tx) => updateExpense(tx, expenseId, { amount: 99999 })),
    ).rejects.toEqual(new FinanceError("below-refunds"));
    await as(adult.user, (tx) => updateExpense(tx, expenseId, { amount: 100000 }));
    expect((await as(adult.user, (tx) => getExpense(tx, expenseId))).finalCost).toBe(0);
  });

  it("003 AC-5.7 editing, deleting and restoring a refund recount the months", async () => {
    const expenseId = await flight();
    const id = await as(adult.user, (tx) => addRefund(tx, expenseId, { amount: 100000 }));
    await as(adult.user, (tx) => updateRefund(tx, id, { amount: 150000, description: "More" }));
    expect(await monthRows(expenseId)).toEqual([[L, 300000, 150000]]);
    await expect(as(adult.user, (tx) => updateRefund(tx, id, { amount: 300001 }))).rejects.toEqual(
      new FinanceError("refund-too-large", 300000),
    );

    await as(adult.user, (tx) => deleteRefund(tx, id));
    expect(await monthRows(expenseId)).toEqual([[L, 300000, 0]]);
    expect((await as(adult.user, listDeleted)).find((each) => each.id === id)).toMatchObject({
      kind: "refund",
      label: "More",
      amount: 150000,
    });
    await as(adult.user, (tx) => restoreRefund(tx, id));
    expect(await monthRows(expenseId)).toEqual([[L, 300000, 150000]]);
  });

  it("a deleted expense's refunds count nowhere and come back with it", async () => {
    const house = await fixtures.moneyHouse("Deleted refunds house");
    const expenseId = await as(house.user, (tx) =>
      createExpense(tx, { amount: 5000, categoryId: house.categories.car!, paidOn: `${L}-05` }),
    );
    await as(house.user, (tx) => addRefund(tx, expenseId, { amount: 2000 }));
    await as(house.user, (tx) => deleteExpense(tx, expenseId));
    expect((await as(house.user, (tx) => getMonthSummary(tx, L))).expenses).toBe(0);
    await as(house.user, (tx) => restoreExpense(tx, expenseId));
    expect((await as(house.user, (tx) => getMonthSummary(tx, L))).expenses).toBe(3000);
  });

  it("another house can't refund or see a refund", async () => {
    const expenseId = await flight();
    const id = await as(adult.user, (tx) => addRefund(tx, expenseId, { amount: 1 }));
    const notFound = new FinanceError("not-found");
    await expect(as(other.user, (tx) => addRefund(tx, expenseId, { amount: 1 }))).rejects.toEqual(
      notFound,
    );
    await expect(as(other.user, (tx) => getRefund(tx, id))).rejects.toEqual(notFound);
    await expect(as(other.user, (tx) => deleteRefund(tx, id))).rejects.toEqual(notFound);
  });
});

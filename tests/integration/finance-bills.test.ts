import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { addMonths, lastDayOf, monthOf, todayIn, type Month } from "@/lib/months";
import {
  confirmBillPeriod,
  createBill,
  FinanceError,
  getBill,
  getBillPeriod,
  getExpense,
  listBills,
  listMonthExpenses,
  listWaitingBills,
} from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 003, T011: setting up, listing and confirming recurring bills
// (User Story 3), as the app calls them. Dates are worked out from today in
// Israel, as the module does.

const fixtures = new Fixtures();
let adult: TestMember & { categories: Record<string, string> };
let admin: TestMember;
let other: TestMember & { categories: Record<string, string> };
let kidId: string;

const today = todayIn("Asia/Jerusalem");
const T = monthOf(today);
const day = (month: Month, dayOfMonth: number) => `${month}-${String(dayOfMonth).padStart(2, "0")}`;

const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

/** A bill's unpaid parts in a month, from the month's list. */
async function billRows(user: SignedInUser, billId: string, month: Month) {
  const items = await as(user, (tx) => listMonthExpenses(tx, month));
  return items.flatMap((item) =>
    item.kind === "bill" && item.billId === billId
      ? [{ amount: item.amount, status: item.status }]
      : [],
  );
}

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Bills house");
  admin = await fixtures.memberWithLogin(adult.houseId, "admin", "Bills admin");
  kidId = await fixtures.kidIn(adult.houseId, "Bills kid");
  other = await fixtures.moneyHouse("Other bills house");
});

afterAll(() => fixtures.cleanUp());

describe("setting up a bill", () => {
  it("003 AC-3.1 a bill is saved with its fields and frequency defaults", async () => {
    const mortgage = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "  Mortgage ",
        amount: "4,200",
        categoryId: adult.categories.housing,
        frequency: "monthly",
        firstDueOn: day(addMonths(T, 1), 10),
        endsOn: day(addMonths(T, 120), 10),
        isFixed: true,
        payerId: admin.memberId,
        paymentMethod: "bank_transfer",
      }),
    );
    const bill = await as(adult.user, (tx) => getBill(tx, mortgage));
    expect(bill).toMatchObject({
      name: "Mortgage",
      amount: 420000,
      categoryId: adult.categories.housing,
      isMust: true,
      payerId: admin.memberId,
      paymentMethod: "bank_transfer",
      frequency: "monthly",
      counting: "paid_month",
      spreadSide: null,
      isFixed: true,
      endsOn: day(addMonths(T, 120), 10),
      nextDueOn: day(addMonths(T, 1), 10),
    });

    // Defaults by frequency: every 2 months is spread over the months
    // before; yearly is counted in the month paid; the payer is the caller.
    const electricity = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "Electricity",
        amount: 84000,
        categoryId: adult.categories.bills,
        frequency: "bimonthly",
        firstDueOn: day(addMonths(T, 3), 15),
        isFixed: false,
      }),
    );
    expect(await as(adult.user, (tx) => getBill(tx, electricity))).toMatchObject({
      counting: "spread",
      spreadSide: "before",
      payerId: adult.memberId,
      paymentMethod: null,
    });
    const insurance = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "Car insurance",
        amount: 360000,
        categoryId: adult.categories.car,
        frequency: "yearly",
        firstDueOn: day(addMonths(T, 4), 1),
        isFixed: true,
        isMust: false,
      }),
    );
    expect(await as(adult.user, (tx) => getBill(tx, insurance))).toMatchObject({
      counting: "paid_month",
      isMust: false,
    });
  });

  it("refuses a kid as payer, another house's category, and an end before the start", async () => {
    const base = {
      name: "Gym",
      amount: 15000,
      categoryId: adult.categories.subscriptions,
      frequency: "monthly",
      firstDueOn: day(T, 1),
      isFixed: true,
    };
    await expect(
      as(adult.user, (tx) => createBill(tx, { ...base, payerId: kidId })),
    ).rejects.toEqual(new FinanceError("invalid-member"));
    await expect(
      as(adult.user, (tx) =>
        createBill(tx, { ...base, categoryId: other.categories.subscriptions }),
      ),
    ).rejects.toEqual(new FinanceError("invalid"));
    await expect(
      as(adult.user, (tx) => createBill(tx, { ...base, endsOn: day(addMonths(T, -1), 1) })),
    ).rejects.toThrow();
  });
});

describe("counting and waiting", () => {
  it("003 AC-3.2 a fixed bill counts as expected from the 1st", async () => {
    // Due on the last day of this month: already counted from the 1st.
    const id = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "City tax",
        amount: 61234,
        categoryId: adult.categories.housing,
        frequency: "monthly",
        firstDueOn: lastDayOf(T),
        isFixed: true,
      }),
    );
    expect(await billRows(adult.user, id, T)).toEqual([{ amount: 61234, status: "expected" }]);
    const waiting = await as(adult.user, listWaitingBills);
    expect(waiting.some((bill) => bill.billId === id)).toBe(lastDayOf(T) === today);
    // Next month hasn't begun: nothing counted there yet.
    expect(await billRows(adult.user, id, addMonths(T, 1))).toEqual([]);
  });

  it("003 AC-3.2 a payment on the 31st falls on each month's last day", async () => {
    const id = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "Loan",
        amount: 100000,
        categoryId: adult.categories.loans,
        frequency: "monthly",
        firstDueOn: "2026-01-31",
        isFixed: true,
      }),
    );
    const february = await as(adult.user, (tx) => getBillPeriod(tx, id, "2026-02"));
    expect(february.period.dueOn).toBe("2026-02-28");
    const april = await as(adult.user, (tx) => getBillPeriod(tx, id, "2026-04"));
    expect(april.period.dueOn).toBe("2026-04-30");
  });

  it("003 AC-3.5 a variable bill shows estimates until entered", async () => {
    // Every 2 months, spread over the 2 months before: the payment due next
    // month covers last month and this month, both already begun.
    const id = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "Water",
        amount: 18001,
        categoryId: adult.categories.bills,
        frequency: "bimonthly",
        firstDueOn: day(addMonths(T, 1), 15),
        isFixed: false,
      }),
    );
    expect(await billRows(adult.user, id, addMonths(T, -1))).toEqual([
      { amount: 9001, status: "estimate" },
    ]);
    expect(await billRows(adult.user, id, T)).toEqual([{ amount: 9000, status: "estimate" }]);
  });

  it("003 AC-3.6 waiting bills are listed from their due date, however long", async () => {
    const id = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "Cleaner",
        amount: 40000,
        categoryId: adult.categories.home_maintenance,
        frequency: "monthly",
        firstDueOn: day(addMonths(T, -3), 1),
        isFixed: true,
      }),
    );
    const waiting = (await as(admin.user, listWaitingBills)).filter((bill) => bill.billId === id);
    expect(waiting.map((bill) => bill.dueMonth)).toEqual([
      addMonths(T, -3),
      addMonths(T, -2),
      addMonths(T, -1),
      T,
    ]);
    expect(waiting.every((bill) => bill.isFixed && bill.amount === 40000)).toBe(true);
    // Each still counts as expected in its month until confirmed.
    expect(await billRows(adult.user, id, addMonths(T, -3))).toEqual([
      { amount: 40000, status: "expected" },
    ]);
  });
});

describe("confirming a payment", () => {
  it("003 AC-3.3 Paid creates one expense from the bill", async () => {
    const id = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "Gym",
        amount: 15000,
        categoryId: adult.categories.subscriptions,
        frequency: "monthly",
        firstDueOn: day(T, 1),
        isFixed: true,
        isMust: false,
        payerId: admin.memberId,
        paymentMethod: "credit_card",
      }),
    );
    expect(await billRows(adult.user, id, T)).toEqual([{ amount: 15000, status: "expected" }]);

    const first = await as(adult.user, (tx) => confirmBillPeriod(tx, id, T));
    expect(first.alreadyPaid).toBe(false);
    const expense = await as(adult.user, (tx) => getExpense(tx, first.expenseId));
    expect(expense).toMatchObject({
      amount: 15000,
      categoryId: adult.categories.subscriptions,
      isMust: false,
      paidBy: admin.memberId,
      paymentMethod: "credit_card",
      paidOn: day(T, 1),
      description: "Gym",
      source: "recurring",
    });
    expect(expense.sourceId).not.toBeNull();
    // The expected amount is gone; the real expense counts instead.
    expect(await billRows(adult.user, id, T)).toEqual([]);
    expect((await as(adult.user, listWaitingBills)).some((bill) => bill.billId === id)).toBe(false);

    // Again (another phone, later): the same expense, nothing new.
    const again = await as(admin.user, (tx) => confirmBillPeriod(tx, id, T));
    expect(again).toEqual({ expenseId: first.expenseId, alreadyPaid: true });
    const { rows } = await sql<{ n: number }>`
      select count(*)::int as n from finance.expenses
      where house_id = ${adult.houseId} and source = 'recurring' and description = 'Gym'`.execute(
      fixtures.db,
    );
    expect(rows[0]?.n).toBe(1);
  });

  it("Paid can change the date and the amount for this payment only", async () => {
    const id = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "Internet",
        amount: 9900,
        categoryId: adult.categories.bills,
        frequency: "monthly",
        firstDueOn: day(addMonths(T, -1), 20),
        isFixed: true,
      }),
    );
    const last = addMonths(T, -1);
    const { expenseId } = await as(adult.user, (tx) =>
      confirmBillPeriod(tx, id, last, { paidOn: day(last, 18), amount: "120" }),
    );
    expect(await as(adult.user, (tx) => getExpense(tx, expenseId))).toMatchObject({
      amount: 12000,
      paidOn: day(last, 18),
      months: [{ month: last, amount: 12000 }],
    });
    // A fixed bill's next payment keeps its own amount.
    const next = await as(adult.user, (tx) => getBillPeriod(tx, id, T));
    expect(next.period.amount).toBe(9900);
  });

  it("003 AC-3.7 entering ₪900 makes the two months ₪450 and the next estimate ₪450", async () => {
    // Due on the 1st of this month, covering the 2 months before it.
    const id = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "Electricity bill",
        amount: 84000,
        categoryId: adult.categories.bills,
        frequency: "bimonthly",
        firstDueOn: day(T, 1),
        isFixed: false,
      }),
    );
    const [before1, before2] = [addMonths(T, -2), addMonths(T, -1)];
    expect(await billRows(adult.user, id, before1)).toEqual([
      { amount: 42000, status: "estimate" },
    ]);
    expect(
      (await as(adult.user, listWaitingBills)).find((bill) => bill.billId === id),
    ).toMatchObject({ dueMonth: T, isFixed: false, amount: 84000 });

    const { expenseId } = await as(adult.user, (tx) =>
      confirmBillPeriod(tx, id, T, { amount: "900" }),
    );
    const expense = await as(adult.user, (tx) => getExpense(tx, expenseId));
    expect(expense).toMatchObject({ amount: 90000, paidOn: today, source: "recurring" });
    expect(expense.months).toEqual([
      { month: before1, amount: 45000 },
      { month: before2, amount: 45000 },
    ]);
    // The estimates for those months are gone…
    expect(await billRows(adult.user, id, before1)).toEqual([]);
    expect(await billRows(adult.user, id, before2)).toEqual([]);
    // …and the next payment (covering this month and next) follows the real bill.
    expect(await billRows(adult.user, id, T)).toEqual([{ amount: 45000, status: "estimate" }]);
    const next = await as(adult.user, (tx) => getBillPeriod(tx, id, addMonths(T, 2)));
    expect(next.period.amount).toBe(90000);
  });

  it("a late bill can cover different months; its estimate per payment follows", async () => {
    const id = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "Gas",
        amount: 20000,
        categoryId: adult.categories.bills,
        frequency: "bimonthly",
        firstDueOn: day(T, 1),
        isFixed: false,
      }),
    );
    // A combined bill of ₪600.00 for 3 months: ₪400.00 per 2-month payment from now on.
    const { expenseId } = await as(adult.user, (tx) =>
      confirmBillPeriod(tx, id, T, {
        amount: 60000,
        coversFrom: addMonths(T, -3),
        coversMonths: 3,
      }),
    );
    expect((await as(adult.user, (tx) => getExpense(tx, expenseId))).months).toEqual([
      { month: addMonths(T, -3), amount: 20000 },
      { month: addMonths(T, -2), amount: 20000 },
      { month: addMonths(T, -1), amount: 20000 },
    ]);
    const next = await as(adult.user, (tx) => getBillPeriod(tx, id, addMonths(T, 2)));
    expect(next.period.amount).toBe(40000);
  });

  it("a month that isn't a due month, another house's bill or a bad id is not-found", async () => {
    const id = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "Every other month",
        amount: 1000,
        categoryId: adult.categories.bills,
        frequency: "bimonthly",
        firstDueOn: day(T, 1),
        isFixed: true,
      }),
    );
    const notFound = new FinanceError("not-found");
    await expect(
      as(adult.user, (tx) => confirmBillPeriod(tx, id, addMonths(T, 1))),
    ).rejects.toEqual(notFound);
    await expect(as(adult.user, (tx) => getBillPeriod(tx, id, addMonths(T, 1)))).rejects.toEqual(
      notFound,
    );
    await expect(as(other.user, (tx) => confirmBillPeriod(tx, id, T))).rejects.toEqual(notFound);
    await expect(as(other.user, (tx) => getBill(tx, id))).rejects.toEqual(notFound);
    await expect(as(adult.user, (tx) => getBill(tx, "not-an-id"))).rejects.toEqual(notFound);
    expect((await as(other.user, listBills)).map((bill) => bill.id)).not.toContain(id);
  });
});

describe("the bills list", () => {
  it("003 AC-3.11 the bills list shows amount, frequency, next date and kind", async () => {
    const house = await fixtures.moneyHouse("Bills list house");
    const id = await as(house.user, (tx) =>
      createBill(tx, {
        name: "Streaming",
        amount: 4990,
        categoryId: house.categories.subscriptions,
        frequency: "monthly",
        firstDueOn: day(addMonths(T, 1), 5),
        isFixed: true,
      }),
    );
    const ended = await as(house.user, (tx) =>
      createBill(tx, {
        name: "Old loan",
        amount: 50000,
        categoryId: house.categories.loans,
        frequency: "monthly",
        firstDueOn: day(addMonths(T, -6), 5),
        endsOn: day(addMonths(T, -4), 5),
        isFixed: true,
      }),
    );
    const bills = await as(house.user, listBills);
    expect(bills.map((bill) => bill.id)).toEqual([id, ended]);
    expect(bills[0]).toMatchObject({
      name: "Streaming",
      amount: 4990,
      frequency: "monthly",
      isFixed: true,
      nextDueOn: day(addMonths(T, 1), 5),
      waiting: 0,
    });
    // Ended: no next date, its unpaid payments still waiting.
    expect(bills[1]).toMatchObject({ nextDueOn: null, waiting: 3 });
    expect(bills[0]?.payer?.name).toBe("Bills list house adult");
  });
});

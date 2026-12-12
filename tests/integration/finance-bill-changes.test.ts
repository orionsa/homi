import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { createDb } from "@/lib/db/client";
import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn, type Month } from "@/lib/months";
import {
  confirmBillPeriod,
  confirmPastBillPeriods,
  createBill,
  deleteBill,
  deleteExpense,
  FinanceError,
  getBillPeriod,
  getExpense,
  listBills,
  listDeleted,
  listMonthExpenses,
  listWaitingBills,
  restoreBill,
  restoreBillPeriod,
  restoreExpense,
  skipBillPeriod,
  updateBill,
  updateExpense,
} from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 003, T013: changing bills "just this one" or "from now on",
// skipping, stopping, deleting and restoring them, past payments, and what
// deleting a bill's expense does (User Story 3; research R5, R7, R10).

const fixtures = new Fixtures();
let adult: TestMember & { categories: Record<string, string> };
let admin: TestMember;

const today = todayIn("Asia/Jerusalem");
const T = monthOf(today);
const day = (month: Month, dayOfMonth: number) => `${month}-${String(dayOfMonth).padStart(2, "0")}`;

const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

/** A fixed monthly bill of ₪150.00 due on the 1st, from `from`. */
const gym = (name: string, from: Month) =>
  as(adult.user, (tx) =>
    createBill(tx, {
      name,
      amount: 15000,
      categoryId: adult.categories.subscriptions,
      frequency: "monthly",
      firstDueOn: day(from, 1),
      isFixed: true,
    }),
  );

const amountOf = async (billId: string, month: Month) =>
  (await as(adult.user, (tx) => getBillPeriod(tx, billId, month))).period.amount;

const waitingMonths = async (billId: string) =>
  (await as(adult.user, listWaitingBills))
    .filter((bill) => bill.billId === billId)
    .map((bill) => bill.dueMonth);

const counted = async (billId: string, month: Month) =>
  (await as(adult.user, (tx) => listMonthExpenses(tx, month))).filter(
    (item) => item.kind === "bill" && item.billId === billId,
  ).length;

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Bill changes house");
  admin = await fixtures.memberWithLogin(adult.houseId, "admin", "Changes admin");
});

afterAll(() => fixtures.cleanUp());

describe("just this one and from now on", () => {
  it("003 AC-3.8 just this one and from now on never change earlier periods", async () => {
    const id = await gym("Gym A", addMonths(T, -2));
    await as(adult.user, (tx) =>
      updateBill(tx, id, { amount: 1 }, { scope: "this", dueMonth: addMonths(T, -1) }),
    );
    expect(await amountOf(id, addMonths(T, -2))).toBe(15000);
    expect(await amountOf(id, addMonths(T, -1))).toBe(1);
    expect(await amountOf(id, T)).toBe(15000);

    await as(admin.user, (tx) =>
      updateBill(
        tx,
        id,
        { amount: "170", payerId: admin.memberId },
        { scope: "from-now-on", dueMonth: T },
      ),
    );
    expect(await amountOf(id, addMonths(T, -2))).toBe(15000);
    expect(await amountOf(id, addMonths(T, -1))).toBe(1);
    expect(await amountOf(id, T)).toBe(17000);
    expect(await amountOf(id, addMonths(T, 1))).toBe(17000);
    const next = await as(adult.user, (tx) => getBillPeriod(tx, id, addMonths(T, 1)));
    expect(next.period.payerId).toBe(admin.memberId);
  });

  it("003 AC-1.8 from now on on a bill's expense changes the bill from that period", async () => {
    const id = await gym("Gym B", addMonths(T, -2));
    const { expenseId } = await as(adult.user, (tx) => confirmBillPeriod(tx, id, addMonths(T, -1)));
    // Just this one: only the expense.
    await as(adult.user, (tx) => updateExpense(tx, expenseId, { amount: 16000 }, "this"));
    expect(await amountOf(id, T)).toBe(15000);
    // From now on: the bill too, from that payment's month on.
    await as(adult.user, (tx) =>
      updateExpense(tx, expenseId, { amount: 18000, isMust: false }, "from-now-on"),
    );
    expect((await as(adult.user, (tx) => getExpense(tx, expenseId))).amount).toBe(18000);
    expect(await amountOf(id, addMonths(T, -2))).toBe(15000);
    expect(await amountOf(id, T)).toBe(18000);
    const current = await as(adult.user, (tx) => getBillPeriod(tx, id, T));
    expect(current.period.isMust).toBe(false);
  });
});

describe("stopping, deleting and restoring", () => {
  it("003 AC-3.9 a stopped bill adds and estimates nothing after its end", async () => {
    const id = await gym("Gym C", addMonths(T, -2));
    const { expenseId } = await as(adult.user, (tx) => confirmBillPeriod(tx, id, addMonths(T, -2)));
    await as(adult.user, (tx) => updateBill(tx, id, { endsOn: day(addMonths(T, -1), 15) }));
    expect(await waitingMonths(id)).toEqual([addMonths(T, -1)]);
    expect(await counted(id, T)).toBe(0);
    // The expense already added stays.
    expect((await as(adult.user, (tx) => getExpense(tx, expenseId))).amount).toBe(15000);
    const bill = (await as(adult.user, listBills)).find((each) => each.id === id);
    expect(bill?.nextDueOn).toBeNull();
    // Taking the end date away starts it again.
    await as(adult.user, (tx) => updateBill(tx, id, { endsOn: null }));
    expect(await counted(id, T)).toBe(1);
  });

  it("003 AC-3.10 a deleted bill disappears, keeps its expenses, and restores from this month", async () => {
    const id = await gym("Gym D", addMonths(T, -3));
    const { expenseId } = await as(adult.user, (tx) => confirmBillPeriod(tx, id, addMonths(T, -3)));
    await as(adult.user, (tx) => deleteBill(tx, id));
    expect((await as(adult.user, listBills)).map((bill) => bill.id)).not.toContain(id);
    expect(await waitingMonths(id)).toEqual([]);
    expect(await counted(id, T)).toBe(0);
    expect((await as(adult.user, (tx) => getExpense(tx, expenseId))).amount).toBe(15000);
    const deleted = (await as(adult.user, listDeleted)).find((record) => record.id === id);
    expect(deleted).toMatchObject({ kind: "bill", label: "Gym D" });
    expect(deleted?.deletedBy?.name).toBe("Bill changes house adult");

    await as(admin.user, (tx) => restoreBill(tx, id));
    // From this month on: the months missed while deleted aren't added back.
    expect(await waitingMonths(id)).toEqual([T]);
    expect(await counted(id, addMonths(T, -1))).toBe(0);
    expect(await counted(id, T)).toBe(1);
    const paid = await as(adult.user, (tx) => getBillPeriod(tx, id, addMonths(T, -3)));
    expect(paid.period.status).toBe("confirmed");
  });

  it("skipping a payment and bringing it back", async () => {
    const id = await gym("Gym E", T);
    await as(adult.user, (tx) => skipBillPeriod(tx, id, T));
    expect(await counted(id, T)).toBe(0);
    expect(await waitingMonths(id)).toEqual([]);
    const deleted = (await as(adult.user, listDeleted)).find(
      (record) => record.kind === "period" && record.id === `${id}/${T}`,
    );
    expect(deleted?.label).toBe("Gym E");
    await expect(as(adult.user, (tx) => skipBillPeriod(tx, id, T))).rejects.toEqual(
      new FinanceError("not-found"),
    );
    await as(adult.user, (tx) => restoreBillPeriod(tx, id, T));
    expect(await counted(id, T)).toBe(1);
  });
});

describe("past payments", () => {
  it("Mark them all as paid confirms each past payment with its own date", async () => {
    const id = await gym("Gym F", addMonths(T, -2));
    const count = await as(adult.user, (tx) => confirmPastBillPeriods(tx, id));
    expect(count).toBe(3);
    expect(await waitingMonths(id)).toEqual([]);
    for (const month of [addMonths(T, -2), addMonths(T, -1), T]) {
      const { period } = await as(adult.user, (tx) => getBillPeriod(tx, id, month));
      expect(period.status, month).toBe("confirmed");
      const expense = await as(adult.user, (tx) => getExpense(tx, period.expenseId!));
      expect(expense.paidOn).toBe(day(month, 1));
    }
  });
});

describe("a bill's expense deleted and restored", () => {
  it("deleting puts the payment back to waiting; restoring confirms it again, unless paid again", async () => {
    const id = await gym("Gym G", T);
    const first = await as(adult.user, (tx) => confirmBillPeriod(tx, id, T));
    await as(adult.user, (tx) => deleteExpense(tx, first.expenseId));
    expect(await waitingMonths(id)).toEqual([T]);
    expect(await counted(id, T)).toBe(1);

    await as(adult.user, (tx) => restoreExpense(tx, first.expenseId));
    expect(await waitingMonths(id)).toEqual([]);
    expect((await as(adult.user, (tx) => getBillPeriod(tx, id, T))).period.expenseId).toBe(
      first.expenseId,
    );

    // Deleted again, then paid again: the old one can't come back.
    await as(adult.user, (tx) => deleteExpense(tx, first.expenseId));
    const second = await as(adult.user, (tx) => confirmBillPeriod(tx, id, T));
    expect(second.expenseId).not.toBe(first.expenseId);
    await expect(as(adult.user, (tx) => restoreExpense(tx, first.expenseId))).rejects.toEqual(
      new FinanceError("paid-again"),
    );
  });
});

describe("review fixes", () => {
  it("003 AC-1.8 from now on passes only what changed to the bill", async () => {
    const id = await gym("Gym H", addMonths(T, -1));
    // Last month's payment changed "just this one" to ₪155, then paid.
    await as(adult.user, (tx) =>
      updateBill(tx, id, { amount: 15500 }, { scope: "this", dueMonth: addMonths(T, -1) }),
    );
    const { expenseId } = await as(adult.user, (tx) => confirmBillPeriod(tx, id, addMonths(T, -1)));
    // Only the category changes "from now on": the bill keeps ₪150.
    await as(adult.user, (tx) =>
      updateExpense(tx, expenseId, { categoryId: adult.categories.health }, "from-now-on"),
    );
    const next = await as(adult.user, (tx) => getBillPeriod(tx, id, T));
    expect(next.period).toMatchObject({ amount: 15000, categoryId: adult.categories.health });
  });

  it("003 AC-3.8 from now on reaches payments after a later change too", async () => {
    const id = await gym("Gym I", addMonths(T, -1));
    await as(adult.user, (tx) =>
      updateBill(tx, id, { amount: 20000 }, { scope: "from-now-on", dueMonth: addMonths(T, 2) }),
    );
    await as(adult.user, (tx) =>
      updateBill(
        tx,
        id,
        { categoryId: adult.categories.health },
        { scope: "from-now-on", dueMonth: T },
      ),
    );
    for (const month of [T, addMonths(T, 1), addMonths(T, 2), addMonths(T, 3)]) {
      const { period } = await as(adult.user, (tx) => getBillPeriod(tx, id, month));
      expect(period.categoryId, month).toBe(adult.categories.health);
    }
    // The later amount change stays where it was.
    expect(await amountOf(id, addMonths(T, 1))).toBe(15000);
    expect(await amountOf(id, addMonths(T, 2))).toBe(20000);
  });

  it("restoring an expense and paying its payment again at once count it once", async () => {
    const second = createDb({ connectionString: inject("databaseUrl") });
    try {
      const id = await gym("Gym J", T);
      const first = await as(adult.user, (tx) => confirmBillPeriod(tx, id, T));
      await as(adult.user, (tx) => deleteExpense(tx, first.expenseId));
      const results = await Promise.allSettled([
        withUserTransaction(adult.user, (tx) => restoreExpense(tx, first.expenseId), fixtures.db),
        withUserTransaction(admin.user, (tx) => confirmBillPeriod(tx, id, T), second),
      ]);
      expect(results.some((result) => result.status === "fulfilled")).toBe(true);
      // Whatever the order, exactly one live expense pays this payment.
      const summary = await as(adult.user, (tx) => listMonthExpenses(tx, T));
      const paid = summary.filter(
        (item) => item.kind === "expense" && item.description === "Gym J",
      );
      expect(paid).toHaveLength(1);
    } finally {
      await second.destroy();
    }
  });
});

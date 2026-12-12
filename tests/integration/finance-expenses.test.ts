import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { SignedInUser } from "@/lib/db/transaction";
import { withUserTransaction } from "@/lib/db/transaction";
import { MAX_AGOROT } from "@/lib/money";
import { monthOf, todayIn } from "@/lib/months";
import {
  createExpense,
  deleteExpense,
  FinanceError,
  getExpense,
  listDeleted,
  listMonthExpenses,
  restoreExpense,
  updateExpense,
} from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 003, T008: expenses in the finance module, as the app calls them
// (inside a user transaction).

const fixtures = new Fixtures();
let adult: TestMember & { categories: Record<string, string> };
let admin: TestMember;
let kidId: string;
let other: TestMember & { categories: Record<string, string> };
let removed: TestMember;
let newcomer: SignedInUser;

const as = <T>(user: SignedInUser, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

const supermarket = () => adult.categories.supermarket!;
const today = () => todayIn("Asia/Jerusalem");

/** What the database holds for an expense's months (not deleted), read directly. */
async function monthRows(expenseId: string) {
  const { rows } = await sql<{ month: string; amount: string; refunded: string }>`
    select to_char(month, 'YYYY-MM') as month, amount::text, refunded::text
    from finance.expense_months
    where expense_id = ${expenseId} and deleted_at is null
    order by month`.execute(fixtures.db);
  return rows.map((row) => ({
    month: row.month,
    amount: Number(row.amount),
    refunded: Number(row.refunded),
  }));
}

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Expenses house");
  admin = await fixtures.memberWithLogin(adult.houseId, "admin", "Expenses admin");
  kidId = await fixtures.kidIn(adult.houseId, "Expenses kid");
  other = await fixtures.moneyHouse("Other expenses house");
  removed = await fixtures.removedMemberWithLogin(adult.houseId, "Gone");
  newcomer = await fixtures.loginWithoutHouse();
});

afterAll(() => fixtures.cleanUp());

describe("adding an expense", () => {
  it("003 AC-1.2 an expense saved with amount and category gets today, the caller, must and manual", async () => {
    const id = await as(adult.user, (tx) =>
      createExpense(tx, { amount: "42.5", categoryId: supermarket() }),
    );
    const expense = await as(adult.user, (tx) => getExpense(tx, id));
    expect(expense).toMatchObject({
      amount: 4250,
      refunded: 0,
      finalCost: 4250,
      categoryId: supermarket(),
      isMust: true,
      paidOn: today(),
      paidBy: adult.memberId,
      paymentMethod: null,
      description: null,
      source: "manual",
      sourceId: null,
      forWhom: [],
    });
    expect(expense.payer?.name).toBe("Expenses house adult");
    expect(await monthRows(id)).toEqual([{ month: monthOf(today()), amount: 4250, refunded: 0 }]);

    const list = await as(adult.user, (tx) => listMonthExpenses(tx, monthOf(today())));
    expect(list.map((each) => each.id)).toContain(id);
  });

  it("003 AC-1.3 amounts are stored and added exactly to the agora", async () => {
    const month = "2031-05";
    const ids = await as(adult.user, async (tx) => [
      await createExpense(tx, { amount: "0.01", categoryId: supermarket(), paidOn: "2031-05-01" }),
      await createExpense(tx, {
        amount: "9,999,999.99",
        categoryId: supermarket(),
        paidOn: "2031-05-02",
      }),
      await createExpense(tx, { amount: 3333, categoryId: supermarket(), paidOn: "2031-05-03" }),
    ]);
    const listed = await as(adult.user, (tx) => listMonthExpenses(tx, month));
    expect(listed.map((each) => each.amount)).toEqual([3333, MAX_AGOROT, 1]);
    const { rows } = await sql<{ total: string }>`
      select sum(amount)::text as total from finance.expense_months
      where expense_id = any(${ids}::uuid[]) and deleted_at is null`.execute(fixtures.db);
    expect(rows[0]?.total).toBe(String(1 + MAX_AGOROT + 3333));

    for (const amount of ["0", "-5", "1.234", "10,000,000", "abc", ""]) {
      await expect(
        as(adult.user, (tx) => createExpense(tx, { amount, categoryId: supermarket() })),
      ).rejects.toThrow();
    }
  });

  it("003 AC-1.4 date, payer, payment method, description and for whom are saved", async () => {
    const id = await as(adult.user, (tx) =>
      createExpense(tx, {
        amount: 12000,
        categoryId: adult.categories.food_out!,
        isMust: false,
        paidOn: "2030-01-15",
        paidBy: admin.memberId,
        paymentMethod: "cash",
        description: "  Pizza night  ",
        forWhom: [kidId, adult.memberId, kidId],
      }),
    );
    const expense = await as(admin.user, (tx) => getExpense(tx, id));
    expect(expense).toMatchObject({
      isMust: false,
      paidOn: "2030-01-15",
      paidBy: admin.memberId,
      paymentMethod: "cash",
      description: "Pizza night",
    });
    expect(new Set(expense.forWhom)).toEqual(new Set([kidId, adult.memberId]));
  });

  it("a kid, a removed member or another house's member can't be the payer", async () => {
    for (const paidBy of [kidId, removed.memberId, other.memberId]) {
      await expect(
        as(adult.user, (tx) =>
          createExpense(tx, { amount: 100, categoryId: supermarket(), paidBy }),
        ),
      ).rejects.toEqual(new FinanceError("invalid-member"));
    }
    await expect(
      as(adult.user, (tx) =>
        createExpense(tx, { amount: 100, categoryId: supermarket(), forWhom: [other.memberId] }),
      ),
    ).rejects.toEqual(new FinanceError("invalid-member"));
  });

  it("another house's category is refused", async () => {
    await expect(
      as(adult.user, (tx) =>
        createExpense(tx, { amount: 100, categoryId: other.categories.supermarket! }),
      ),
    ).rejects.toEqual(new FinanceError("invalid"));
  });

  it("003 FR-005 for whom never changes a total", async () => {
    const month = "2031-08";
    await as(adult.user, (tx) =>
      createExpense(tx, {
        amount: 500,
        categoryId: supermarket(),
        paidOn: "2031-08-01",
        forWhom: [kidId],
      }),
    );
    const listed = await as(adult.user, (tx) => listMonthExpenses(tx, month));
    expect(listed.map((each) => each.amount)).toEqual([500]);
  });
});

describe("the month's list", () => {
  it("003 AC-1.5 newest date first, and one category when asked", async () => {
    const month = "2031-03";
    await as(adult.user, async (tx) => {
      await createExpense(tx, { amount: 100, categoryId: supermarket(), paidOn: "2031-03-02" });
      await createExpense(tx, {
        amount: 200,
        categoryId: adult.categories.car!,
        paidOn: "2031-03-20",
      });
      await createExpense(tx, { amount: 300, categoryId: supermarket(), paidOn: "2031-03-10" });
      // Another month: not listed.
      await createExpense(tx, { amount: 400, categoryId: supermarket(), paidOn: "2031-04-01" });
    });
    const all = await as(adult.user, (tx) => listMonthExpenses(tx, month));
    expect(all.map((each) => each.paidOn)).toEqual(["2031-03-20", "2031-03-10", "2031-03-02"]);
    const onlySupermarket = await as(adult.user, (tx) =>
      listMonthExpenses(tx, month, { categoryId: supermarket() }),
    );
    expect(onlySupermarket.map((each) => each.amount)).toEqual([300, 100]);
  });
});

describe("changing an expense", () => {
  it("003 AC-1.6 changing the date moves the expense to its new month", async () => {
    const id = await as(adult.user, (tx) =>
      createExpense(tx, { amount: 7000, categoryId: supermarket(), paidOn: "2031-06-30" }),
    );
    // Another adult (the admin) changes it.
    await as(admin.user, (tx) =>
      updateExpense(tx, id, { paidOn: "2031-07-01", amount: "75.25", paidBy: admin.memberId }),
    );
    expect(await monthRows(id)).toEqual([{ month: "2031-07", amount: 7525, refunded: 0 }]);
    const june = await as(adult.user, (tx) => listMonthExpenses(tx, "2031-06"));
    expect(june.map((each) => each.id)).not.toContain(id);
    const july = await as(adult.user, (tx) => listMonthExpenses(tx, "2031-07"));
    expect(july.find((each) => each.id === id)).toMatchObject({
      amount: 7525,
      paidBy: admin.memberId,
    });
  });

  it("a payer who left stays when the payer isn't changed", async () => {
    const leaving = await fixtures.memberWithLogin(adult.houseId, "adult", "Leaving soon");
    const id = await as(adult.user, (tx) =>
      createExpense(tx, { amount: 100, categoryId: supermarket(), paidBy: leaving.memberId }),
    );
    await sql`update identity.members set removed_at = now(), removed_reason = 'left'
      where id = ${leaving.memberId}`.execute(fixtures.db);
    await as(adult.user, (tx) => updateExpense(tx, id, { description: "Still theirs" }));
    const expense = await as(adult.user, (tx) => getExpense(tx, id));
    expect(expense.paidBy).toBe(leaving.memberId);
    expect(expense.payer?.former).toBe(true);
  });
});

describe("deleting and restoring", () => {
  it("003 AC-1.7 a deleted expense leaves the month and comes back unchanged", async () => {
    const id = await as(adult.user, (tx) =>
      createExpense(tx, {
        amount: 9900,
        categoryId: supermarket(),
        paidOn: "2031-09-09",
        description: "Back again",
        forWhom: [kidId],
      }),
    );
    const before = await as(adult.user, (tx) => getExpense(tx, id));
    await as(admin.user, (tx) => deleteExpense(tx, id));

    const month = await as(adult.user, (tx) => listMonthExpenses(tx, "2031-09"));
    expect(month.map((each) => each.id)).not.toContain(id);
    await expect(as(adult.user, (tx) => getExpense(tx, id))).rejects.toEqual(
      new FinanceError("not-found"),
    );
    const deleted = await as(adult.user, listDeleted);
    expect(deleted.find((each) => each.id === id)).toMatchObject({
      kind: "expense",
      label: "Back again",
      amount: 9900,
      date: "2031-09-09",
    });
    expect(deleted.find((each) => each.id === id)?.deletedBy?.name).toBe("Expenses admin");

    await as(adult.user, (tx) => restoreExpense(tx, id));
    expect(await as(adult.user, (tx) => getExpense(tx, id))).toEqual(before);
    const after = await as(adult.user, listDeleted);
    expect(after.map((each) => each.id)).not.toContain(id);
  });

  it("deleting twice or restoring what isn't deleted is not-found", async () => {
    const id = await as(adult.user, (tx) =>
      createExpense(tx, { amount: 100, categoryId: supermarket() }),
    );
    await expect(as(adult.user, (tx) => restoreExpense(tx, id))).rejects.toEqual(
      new FinanceError("not-found"),
    );
    await as(adult.user, (tx) => deleteExpense(tx, id));
    await expect(as(adult.user, (tx) => deleteExpense(tx, id))).rejects.toEqual(
      new FinanceError("not-found"),
    );
  });
});

describe("who may", () => {
  it("003 AC-9.3 an adult and an admin can do every expense action", async () => {
    for (const person of [adult, admin]) {
      const id = await as(person.user, (tx) =>
        createExpense(tx, { amount: 100, categoryId: supermarket() }),
      );
      await as(person.user, (tx) => updateExpense(tx, id, { amount: 200 }));
      await as(person.user, (tx) => getExpense(tx, id));
      await as(person.user, (tx) => listMonthExpenses(tx, monthOf(today())));
      await as(person.user, (tx) => deleteExpense(tx, id));
      await as(person.user, listDeleted);
      await as(person.user, (tx) => restoreExpense(tx, id));
    }
  });

  it("another house's member finds nothing and can change nothing", async () => {
    const id = await as(adult.user, (tx) =>
      createExpense(tx, { amount: 100, categoryId: supermarket(), paidOn: "2031-10-10" }),
    );
    const notFound = new FinanceError("not-found");
    await expect(as(other.user, (tx) => getExpense(tx, id))).rejects.toEqual(notFound);
    await expect(as(other.user, (tx) => updateExpense(tx, id, { amount: 1 }))).rejects.toEqual(
      notFound,
    );
    await expect(as(other.user, (tx) => deleteExpense(tx, id))).rejects.toEqual(notFound);
    expect(await as(other.user, (tx) => listMonthExpenses(tx, "2031-10"))).toEqual([]);
  });

  it("newcomers and removed members are refused", async () => {
    const refused = new FinanceError("not-allowed");
    for (const user of [newcomer, removed.user]) {
      await expect(
        as(user, (tx) => createExpense(tx, { amount: 100, categoryId: supermarket() })),
      ).rejects.toEqual(refused);
      await expect(as(user, (tx) => listMonthExpenses(tx, "2031-10"))).rejects.toEqual(refused);
      await expect(as(user, listDeleted)).rejects.toEqual(refused);
    }
  });
});

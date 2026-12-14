import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { MAX_AGOROT } from "@/lib/money";
import {
  createShoppingExpenses,
  createStore,
  deleteCategory,
  deleteExpense,
  FinanceError,
  getExpense,
  listExpensesBySource,
  updateExpense,
} from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 005, T005 (research R4, R5): the finance side of finishing a shopping
// trip, and how shopping history reads a trip's expenses as they are now.

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let adult: MoneyMember;
let other: MoneyMember;
let store: string;
let otherStore: string;
let kidId: string;
let removedId: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const trip = (overrides: Record<string, unknown> = {}) => ({
  tripId: randomUUID(),
  mustAmount: 41230,
  notMustAmount: 5890,
  categoryId: adult.categories.supermarket,
  storeId: store,
  paidBy: adult.memberId,
  paidOn: "2027-03-14",
  ...overrides,
});

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Shopping money house");
  other = await fixtures.moneyHouse("Other money house");
  store = await as(adult, (tx) => createStore(tx, "Shufersal"));
  otherStore = await as(other, (tx) => createStore(tx, "Rami Levy"));
  kidId = await fixtures.kidIn(adult.houseId, "Shopping kid");
  removedId = (await fixtures.removedMemberWithLogin(adult.houseId, "Shopping leaver")).memberId;
});

afterAll(() => fixtures.cleanUp());

describe("createShoppingExpenses (research R4)", () => {
  it("005 AC-2.5 a trip's amounts become a must and a nice-to-have expense, source shopping", async () => {
    const input = trip();
    const ids = await as(adult, (tx) => createShoppingExpenses(tx, input));
    expect(ids.mustExpenseId).not.toBeNull();
    expect(ids.notMustExpenseId).not.toBeNull();

    const must = await as(adult, (tx) => getExpense(tx, ids.mustExpenseId!));
    expect(must).toMatchObject({
      amount: 41230,
      isMust: true,
      categoryId: adult.categories.supermarket,
      paidBy: adult.memberId,
      paidOn: "2027-03-14",
      source: "shopping",
      sourceId: input.tripId,
      store: { id: store, name: "Shufersal" },
      months: [{ month: "2027-03", amount: 41230 }],
    });
    const notMust = await as(adult, (tx) => getExpense(tx, ids.notMustExpenseId!));
    expect(notMust).toMatchObject({
      amount: 5890,
      isMust: false,
      source: "shopping",
      sourceId: input.tripId,
    });
  });

  it("005 AC-2.5 an amount of 0 makes no expense, and the maximum is kept to the agora", async () => {
    const onlyMust = await as(adult, (tx) =>
      createShoppingExpenses(tx, trip({ mustAmount: MAX_AGOROT, notMustAmount: 0 })),
    );
    expect(onlyMust.notMustExpenseId).toBeNull();
    expect((await as(adult, (tx) => getExpense(tx, onlyMust.mustExpenseId!))).amount).toBe(
      MAX_AGOROT,
    );

    const onlyNotMust = await as(adult, (tx) =>
      createShoppingExpenses(tx, trip({ mustAmount: 0, notMustAmount: 1 })),
    );
    expect(onlyNotMust.mustExpenseId).toBeNull();
    expect(onlyNotMust.notMustExpenseId).not.toBeNull();

    const none = await as(adult, (tx) =>
      createShoppingExpenses(tx, trip({ mustAmount: 0, notMustAmount: 0 })),
    );
    expect(none).toEqual({ mustExpenseId: null, notMustExpenseId: null });
  });

  it("refuses another house's category, store or member, and amounts out of range", async () => {
    const refused = (overrides: Record<string, unknown>) =>
      as(adult, (tx) => createShoppingExpenses(tx, trip(overrides)));
    await expect(refused({ categoryId: other.categories.supermarket })).rejects.toEqual(
      new FinanceError("invalid"),
    );
    await expect(refused({ storeId: otherStore })).rejects.toEqual(new FinanceError("invalid"));
    await expect(refused({ paidBy: other.memberId })).rejects.toEqual(
      new FinanceError("invalid-member"),
    );
    await expect(refused({ mustAmount: -1 })).rejects.toThrow();
    await expect(refused({ notMustAmount: MAX_AGOROT + 1 })).rejects.toThrow();
    await expect(refused({ mustAmount: 10.5 })).rejects.toThrow();
  });

  it("refuses a kid or a removed member as payer, and a deleted category", async () => {
    const refused = (overrides: Record<string, unknown>) =>
      as(adult, (tx) => createShoppingExpenses(tx, trip(overrides)));
    for (const paidBy of [kidId, removedId]) {
      await expect(refused({ paidBy })).rejects.toEqual(new FinanceError("invalid-member"));
    }
    const gone = adult.categories.gifts_events!;
    await as(adult, (tx) => deleteCategory(tx, gone));
    await expect(refused({ categoryId: gone })).rejects.toEqual(new FinanceError("invalid"));
  });

  it("refuses a second set of expenses for the same trip, even after they were deleted", async () => {
    const input = trip();
    const ids = await as(adult, (tx) => createShoppingExpenses(tx, input));
    await expect(as(adult, (tx) => createShoppingExpenses(tx, input))).rejects.toEqual(
      new FinanceError("already-recorded"),
    );
    await as(adult, (tx) => deleteExpense(tx, ids.mustExpenseId!));
    await as(adult, (tx) => deleteExpense(tx, ids.notMustExpenseId!));
    await expect(as(adult, (tx) => createShoppingExpenses(tx, input))).rejects.toEqual(
      new FinanceError("already-recorded"),
    );
  });
});

describe("listExpensesBySource (research R5)", () => {
  it("005 AC-5.3 expenses by source show their current amount and deleted state", async () => {
    const input = trip();
    const ids = await as(adult, (tx) => createShoppingExpenses(tx, input));
    await as(adult, (tx) => updateExpense(tx, ids.mustExpenseId!, { amount: "400" }));
    await as(adult, (tx) => deleteExpense(tx, ids.notMustExpenseId!));

    const found = await as(adult, (tx) => listExpensesBySource(tx, "shopping", [input.tripId]));
    expect(found).toEqual([
      {
        id: ids.mustExpenseId,
        sourceId: input.tripId,
        isMust: true,
        amount: 40000,
        deleted: false,
      },
      {
        id: ids.notMustExpenseId,
        sourceId: input.tripId,
        isMust: false,
        amount: 5890,
        deleted: true,
      },
    ]);
  });

  it("finds only the caller's house's expenses, from that source", async () => {
    const input = trip();
    await as(adult, (tx) => createShoppingExpenses(tx, input));
    expect(await as(other, (tx) => listExpensesBySource(tx, "shopping", [input.tripId]))).toEqual(
      [],
    );
    expect(await as(adult, (tx) => listExpensesBySource(tx, "task", [input.tripId]))).toEqual([]);
    expect(await as(adult, (tx) => listExpensesBySource(tx, "shopping", []))).toEqual([]);
  });
});

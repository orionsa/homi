import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import {
  createExpense,
  createStore,
  FinanceError,
  getExpense,
  listStores,
  renameStore,
  setStoreHidden,
  updateExpense,
} from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 003, T023: stores (AC-7.6), as the app calls them.

const fixtures = new Fixtures();
let adult: TestMember & { categories: Record<string, string> };
let other: TestMember & { categories: Record<string, string> };

const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Stores house");
  other = await fixtures.moneyHouse("Other stores house");
});

afterAll(() => fixtures.cleanUp());

describe("stores", () => {
  it("003 AC-7.6 a store name in another case picks the same store", async () => {
    const shufersal = await as(adult.user, (tx) => createStore(tx, " Shufersal "));
    expect(await as(adult.user, (tx) => createStore(tx, "SHUFERSAL"))).toBe(shufersal);
    const expenseId = await as(adult.user, (tx) =>
      createExpense(tx, {
        amount: 100,
        categoryId: adult.categories.supermarket!,
        storeId: shufersal,
      }),
    );
    expect((await as(adult.user, (tx) => getExpense(tx, expenseId))).store).toEqual({
      id: shufersal,
      name: "Shufersal",
    });
    await as(adult.user, (tx) => updateExpense(tx, expenseId, { storeId: null }));
    expect((await as(adult.user, (tx) => getExpense(tx, expenseId))).store).toBeNull();
    // Another house's store can't be used; they don't see this one.
    const theirs = await as(other.user, (tx) => createStore(tx, "Theirs"));
    await expect(
      as(adult.user, (tx) =>
        createExpense(tx, { amount: 1, categoryId: adult.categories.car!, storeId: theirs }),
      ),
    ).rejects.toEqual(new FinanceError("invalid"));
    expect((await as(other.user, listStores)).map((store) => store.id)).not.toContain(shufersal);
  });

  it("003 AC-7.6 renaming and hiding a store", async () => {
    const rami = await as(adult.user, (tx) => createStore(tx, "Rami Levy"));
    await as(adult.user, (tx) => createStore(tx, "Victory"));
    await expect(as(adult.user, (tx) => renameStore(tx, rami, "victory"))).rejects.toEqual(
      new FinanceError("name-taken"),
    );
    await as(adult.user, (tx) => renameStore(tx, rami, "Rami Levy Hashikma"));
    const expenseId = await as(adult.user, (tx) =>
      createExpense(tx, { amount: 100, categoryId: adult.categories.supermarket!, storeId: rami }),
    );
    await as(adult.user, (tx) => setStoreHidden(tx, rami, true));
    expect((await as(adult.user, (tx) => listStores(tx))).map((store) => store.id)).not.toContain(
      rami,
    );
    expect(
      (await as(adult.user, (tx) => listStores(tx, { includeHidden: true }))).find(
        (s) => s.id === rami,
      ),
    ).toMatchObject({ name: "Rami Levy Hashikma", hidden: true });
    expect((await as(adult.user, (tx) => getExpense(tx, expenseId))).store?.id).toBe(rami);
    // Typing its name again shows it again.
    expect(await as(adult.user, (tx) => createStore(tx, "rami levy hashikma"))).toBe(rami);
    expect((await as(adult.user, (tx) => listStores(tx))).map((store) => store.id)).toContain(rami);
  });
});

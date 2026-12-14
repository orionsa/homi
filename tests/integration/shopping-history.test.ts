import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { createStore, deleteExpense, listExpensesBySource, updateExpense } from "@/modules/finance";
import {
  addItem,
  createList,
  createQuickList,
  deleteList,
  getCurrentTrip,
  getTrip,
  historyLists,
  listLists,
  listTrips,
  restoreList,
  setChecked,
  setUpHouseShopping,
  TRIPS_PER_PAGE,
} from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { finishAsShopper } from "./finish-as-shopper";

// Spec 005, T017: history and a trip's page (AC-5.1–5.4; research R5).

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let adult: MoneyMember;
let partner: TestMember;
let other: MoneyMember;
let store: string;
let mainListId: string;
let pharmacyId: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const refusal = (code: string) => expect.objectContaining({ name: "ShoppingError", code });

/** A trip of the list with the items given (those marked checked), finished by `by`. */
async function trip(
  listId: string,
  items: { name: string; checked?: boolean }[],
  amounts: { must: string; notMust: string },
  by: TestMember = adult,
): Promise<string> {
  const tripId = (await as(adult, (tx) => getCurrentTrip(tx, listId))).trip.id;
  for (const item of items) {
    const { item: added } = await as(adult, (tx) => addItem(tx, { tripId, name: item.name }));
    if (item.checked) await as(adult, (tx) => setChecked(tx, added.id, true));
  }
  await as(by, (tx) =>
    finishAsShopper(tx, {
      tripId,
      storeId: store,
      mustAmount: amounts.must,
      notMustAmount: amounts.notMust,
      categoryId: adult.categories.supermarket,
      carryOverItemIds: [],
    }),
  );
  return tripId;
}

let first: string;
let second: string;
let quickTrip: string;
let pharmacyTrip: string;

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("History house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
  other = await fixtures.moneyHouse("Other history house");
  await as(adult, (tx) => setUpHouseShopping(tx));
  await as(other, (tx) => setUpHouseShopping(tx));
  store = await as(adult, (tx) => createStore(tx, "Corner shop"));
  mainListId = (await as(adult, (tx) => listLists(tx))).find((list) => list.isMain)!.id;
  pharmacyId = await as(adult, (tx) =>
    createList(tx, { name: "Pharmacy", categoryId: adult.categories.health }),
  );
  first = await trip(mainListId, [{ name: "Milk", checked: true }], { must: "100", notMust: "0" });
  second = await trip(
    mainListId,
    [{ name: "Bread", checked: true }, { name: "Chocolate", checked: true }, { name: "Eggs" }],
    { must: "412.30", notMust: "58.90" },
    partner,
  );
  const quickId = await as(adult, (tx) => createQuickList(tx, { name: "Party" }));
  quickTrip = await trip(quickId, [{ name: "Candles", checked: true }], {
    must: "20",
    notMust: "5",
  });
  pharmacyTrip = await trip(pharmacyId, [{ name: "Plasters", checked: true }], {
    must: "30",
    notMust: "0",
  });
  // Another house's trip: never shown here.
  const theirs = (await as(other, (tx) => listLists(tx))).find((list) => list.isMain)!.id;
  const theirStore = await as(other, (tx) => createStore(tx, "Their shop"));
  const theirTrip = (await as(other, (tx) => getCurrentTrip(tx, theirs))).trip.id;
  const { item } = await as(other, (tx) => addItem(tx, { tripId: theirTrip, name: "Tea" }));
  await as(other, (tx) => setChecked(tx, item.id, true));
  await as(other, (tx) =>
    finishAsShopper(tx, {
      tripId: theirTrip,
      storeId: theirStore,
      mustAmount: "9",
      notMustAmount: "0",
      carryOverItemIds: [],
    }),
  );
});

afterAll(() => fixtures.cleanUp());

describe("history (R5)", () => {
  it("005 AC-5.1 history lists trips newest first with store, shopper and amounts", async () => {
    const { trips, hasMore } = await as(partner, (tx) => listTrips(tx, { listId: mainListId }));
    expect(hasMore).toBe(false);
    expect(trips.map((each) => each.id)).toEqual([second, first]);
    expect(trips[0]).toMatchObject({
      storeName: "Corner shop",
      finishedBy: expect.objectContaining({ name: "Partner" }),
      must: { amount: 41230, typed: 41230, changed: false, deleted: false },
      notMust: { amount: 5890, deleted: false },
      total: 47120,
    });
    // A 0 amount made no expense: 0, nothing to link to.
    expect(trips[1]!.notMust).toEqual({
      expenseId: null,
      amount: 0,
      typed: 0,
      changed: false,
      deleted: false,
    });
  });

  it("005 AC-5.2 a trip shows bought and not-bought items and links to its expenses", async () => {
    const shown = await as(partner, (tx) => getTrip(tx, second));
    const names = (groups: typeof shown.bought) =>
      groups.flatMap((group) => group.items.map((item) => item.name)).sort();
    expect(names(shown.bought)).toEqual(["Bread", "Chocolate"]);
    expect(names(shown.notBought)).toEqual(["Eggs"]);
    // The links go to the trip's own expenses in money.
    const expenses = await as(partner, (tx) => listExpensesBySource(tx, "shopping", [second]));
    expect(shown.must.expenseId).toBe(expenses.find((each) => each.isMust)!.id);
    expect(shown.notMust.expenseId).toBe(expenses.find((each) => !each.isMust)!.id);
    // Not another house's trip, an open one, or something that isn't an id.
    const open = (await as(adult, (tx) => getCurrentTrip(tx, mainListId))).trip.id;
    await expect(as(other, (tx) => getTrip(tx, second))).rejects.toEqual(refusal("not-found"));
    await expect(as(adult, (tx) => getTrip(tx, open))).rejects.toEqual(refusal("not-found"));
    await expect(as(adult, (tx) => getTrip(tx, "nope"))).rejects.toEqual(refusal("not-found"));
  });

  it("005 AC-5.3 a trip shows its expense's new amount, or that it was deleted, after a change in money", async () => {
    const before = await as(adult, (tx) => getTrip(tx, quickTrip));
    await as(adult, (tx) => updateExpense(tx, before.must.expenseId!, { amount: 2250 }));
    await as(adult, (tx) => deleteExpense(tx, before.notMust.expenseId!));
    const after = await as(adult, (tx) => getTrip(tx, quickTrip));
    expect(after.must).toMatchObject({ amount: 2250, typed: 2000, changed: true, deleted: false });
    expect(after.notMust).toMatchObject({ typed: 500, deleted: true, changed: false });
    // A deleted amount doesn't count in the total; history says the same.
    expect(after.total).toBe(2250);
    const { trips } = await as(adult, (tx) => listTrips(tx));
    expect(trips.find((each) => each.id === quickTrip)).toMatchObject({ total: 2250 });
  });

  it("005 AC-5.4 history shows every list's trips and filters by list", async () => {
    const { trips } = await as(adult, (tx) => listTrips(tx));
    // Every list, quick lists included, newest first; nothing of the other house.
    expect(trips.map((each) => each.id)).toEqual([pharmacyTrip, quickTrip, second, first]);
    expect(trips[1]!.list).toMatchObject({ kind: "quick", name: "Party" });
    const pharmacy = await as(adult, (tx) => listTrips(tx, { listId: pharmacyId }));
    expect(pharmacy.trips.map((each) => each.id)).toEqual([pharmacyTrip]);
    // A deleted list's past trips stay (AC-3.6), so money's links to them still work.
    await as(adult, (tx) => deleteList(tx, pharmacyId));
    try {
      expect((await as(adult, (tx) => listTrips(tx))).trips[0]!.id).toBe(pharmacyTrip);
      expect((await as(adult, (tx) => getTrip(tx, pharmacyTrip))).list.id).toBe(pharmacyId);
    } finally {
      await as(adult, (tx) => restoreList(tx, pharmacyId));
    }
  });

  it("005 AC-5.4 the filter offers every list, finished quick lists included", async () => {
    // An open quick list has no trips to show yet: not offered.
    await as(adult, (tx) => createQuickList(tx, { name: "Still open" }));
    const offered = await as(partner, (tx) => historyLists(tx));
    expect(offered.map((list) => [list.isMain, list.name])).toEqual([
      [true, null],
      [false, "Pharmacy"],
      [false, "Party"],
    ]);
    expect(offered.map((list) => list.kind)).toEqual(["recurring", "recurring", "quick"]);
    // Another house's lists are never offered.
    const theirs = await as(other, (tx) => historyLists(tx));
    expect(theirs.map((list) => list.id)).not.toContain(pharmacyId);
  });

  it("history comes a page at a time, newest first", async () => {
    expect(TRIPS_PER_PAGE).toBeGreaterThanOrEqual(20);
    const all = (await as(adult, (tx) => listTrips(tx))).trips.map((each) => each.id);
    // Going on after the second trip gives the ones after it.
    const rest = await as(adult, (tx) => listTrips(tx, { after: all[1] }));
    expect(rest.trips.map((each) => each.id)).toEqual(all.slice(2));
    expect(rest.hasMore).toBe(false);
  });

  it("history's pages miss no trip finished within the same millisecond", async () => {
    const all = (await as(adult, (tx) => listTrips(tx))).trips.map((each) => each.id);
    // The two oldest trips a few microseconds apart: the database keeps them, a JS Date can't.
    const [older, oldest] = all.slice(-2);
    // A finished trip is guarded by a trigger; set up straight, past it (test only).
    await fixtures.db.transaction().execute(async (trx) => {
      await sql`set local session_replication_role = replica`.execute(trx);
      await sql`update shopping.trips set finished_at = '2026-01-01 10:00:00.123456+00'
        where id = ${older}`.execute(trx);
      await sql`update shopping.trips set finished_at = '2026-01-01 10:00:00.123100+00'
        where id = ${oldest}`.execute(trx);
    });
    const rest = await as(adult, (tx) => listTrips(tx, { after: older }));
    expect(rest.trips.map((each) => each.id)).toEqual([oldest]);
    // An id that isn't a trip of the house starts from the newest.
    const fromOther = await as(other, (tx) => listTrips(tx, { after: older }));
    expect(fromOther.trips).toHaveLength(1);
  });
});

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { withUserTransaction } from "@/lib/db/transaction";
import { createStore, setCategoryHidden } from "@/modules/finance";
import {
  addItem,
  createQuickList,
  deleteList,
  getCurrentTrip,
  listDeleted,
  listEnded,
  listLists,
  restoreList,
  setChecked,
  setUpHouseShopping,
  updateItem,
} from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { finishAsShopper } from "./finish-as-shopper";

// Spec 005, T016: quick lists (AC-4.1–4.4; research R7).

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let adult: MoneyMember;
let partner: TestMember;
let other: MoneyMember;
let store: string;
let mainListId: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const refusal = (code: string) => expect.objectContaining({ name: "ShoppingError", code });

async function names(listId: string): Promise<string[]> {
  const trip = await as(adult, (tx) => getCurrentTrip(tx, listId));
  return trip.groups.flatMap((group) => group.items.map((item) => item.name)).sort();
}

/** A quick list with the items given; those marked are checked. Returns its ids. */
async function quickList(
  name: string,
  items: { name: string; checked?: boolean; quantity?: string }[],
): Promise<{ listId: string; tripId: string; itemIds: Record<string, string> }> {
  const listId = await as(adult, (tx) => createQuickList(tx, { name }));
  const tripId = (await as(adult, (tx) => getCurrentTrip(tx, listId))).trip.id;
  const itemIds: Record<string, string> = {};
  for (const item of items) {
    const { item: added } = await as(partner, (tx) =>
      addItem(tx, {
        tripId,
        name: item.name,
        ...(item.quantity ? { quantity: item.quantity } : {}),
      }),
    );
    if (item.checked) await as(adult, (tx) => setChecked(tx, added.id, true));
    itemIds[item.name] = added.id;
  }
  return { listId, tripId, itemIds };
}

const finish = (tripId: string, overrides: Record<string, unknown> = {}) => ({
  tripId,
  storeId: store,
  mustAmount: "30",
  notMustAmount: "0",
  categoryId: adult.categories.supermarket,
  carryOverItemIds: [],
  ...overrides,
});

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Quick house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
  other = await fixtures.moneyHouse("Other quick house");
  await as(adult, (tx) => setUpHouseShopping(tx));
  await as(other, (tx) => setUpHouseShopping(tx));
  store = await as(adult, (tx) => createStore(tx, "Corner shop"));
  mainListId = (await as(adult, (tx) => listLists(tx))).find((list) => list.isMain)!.id;
});

afterAll(() => fixtures.cleanUp());

describe("quick lists (R7)", () => {
  it("005 AC-4.1 a quick list without a name shows Quick list and the date", async () => {
    const unnamed = await as(adult, (tx) => createQuickList(tx, { name: "   " }));
    const named = await as(adult, (tx) => createQuickList(tx, { name: " Party " }));
    const lists = await as(adult, (tx) => listLists(tx));
    const shown = (id: string) => lists.find((list) => list.id === id)!;
    // No name: the screens show "Quick list" and its date (list-name.ts).
    expect(shown(unnamed)).toMatchObject({
      kind: "quick",
      name: null,
      categoryId: null,
      itemCount: 0,
    });
    expect(shown(named)).toMatchObject({ kind: "quick", name: "Party" });
    // After the recurring lists.
    const kinds = lists.map((list) => list.kind);
    expect(kinds.indexOf("quick")).toBeGreaterThan(kinds.lastIndexOf("recurring"));
    // Up to 40 characters; a name in use by an open list is refused.
    await expect(
      as(adult, (tx) => createQuickList(tx, { name: "x".repeat(41) })),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(as(adult, (tx) => createQuickList(tx, { name: "party" }))).rejects.toEqual(
      refusal("name-taken"),
    );
    // Starts empty: no regular items.
    expect(await names(unnamed)).toEqual([]);
  });

  it("005 AC-4.2 a quick list's items are added, changed and checked like any list", async () => {
    const { listId, itemIds } = await quickList("Picnic", [{ name: "Rolls" }, { name: "Juice" }]);
    await as(adult, (tx) => updateItem(tx, { itemId: itemIds.Rolls, quantity: "6" }));
    await as(partner, (tx) => setChecked(tx, itemIds.Juice!, true));
    const trip = await as(adult, (tx) => getCurrentTrip(tx, listId));
    const items = trip.groups.flatMap((group) => group.items);
    expect(items.find((item) => item.name === "Rolls")!.quantity).toBe("6");
    expect(items.find((item) => item.name === "Juice")!.checkedAt).not.toBeNull();
  });

  it("005 AC-4.3 finishing a quick list uses the chosen category and archives it", async () => {
    const { listId, tripId } = await quickList("Barbecue", [{ name: "Charcoal", checked: true }]);
    const done = await as(adult, (tx) =>
      finishAsShopper(tx, finish(tripId, { categoryId: adult.categories.leisure })),
    );
    expect(done.nextTripId).toBeNull();
    const { rows } = await sql<{ category_id: string }>`
      select category_id from finance.expenses where source = 'shopping' and source_id = ${tripId}`.execute(
      fixtures.db,
    );
    expect(rows.map((row) => row.category_id)).toEqual([adult.categories.leisure]);
    // Gone from Shopping, with no new list.
    expect((await as(adult, (tx) => listLists(tx))).map((list) => list.id)).not.toContain(listId);
    await expect(as(adult, (tx) => getCurrentTrip(tx, listId))).rejects.toEqual(
      refusal("not-found"),
    );
    const { rows: trips } = await sql<{ n: string }>`
      select count(*)::text as n from shopping.trips where list_id = ${listId}`.execute(
      fixtures.db,
    );
    expect(trips[0]!.n).toBe("1");
    // A quick list needs a category chosen, and one that's offered: not hidden.
    const second = await quickList("No category", [{ name: "Ice", checked: true }]);
    await expect(
      as(adult, (tx) => finishAsShopper(tx, finish(second.tripId, { categoryId: undefined }))),
    ).rejects.toEqual(refusal("invalid"));
    const health = adult.categories.health!;
    await as(adult, (tx) => setCategoryHidden(tx, health, true));
    try {
      await expect(
        as(adult, (tx) => finishAsShopper(tx, finish(second.tripId, { categoryId: health }))),
      ).rejects.toEqual(refusal("not-found"));
    } finally {
      await as(adult, (tx) => setCategoryHidden(tx, health, false));
    }
  });

  it("005 AC-4.3 without a list chosen, a quick list's unchecked items go nowhere", async () => {
    const before = await names(mainListId);
    const { tripId, itemIds } = await quickList("Errands", [
      { name: "Stamps", checked: true },
      { name: "Envelopes" },
    ]);
    await as(adult, (tx) =>
      finishAsShopper(tx, finish(tripId, { carryOverItemIds: [itemIds.Envelopes] })),
    );
    expect(await names(mainListId)).toEqual(before);
  });

  it("a screen left on a finished or deleted list learns which (listEnded)", async () => {
    const finished = await quickList("Done soon", [{ name: "Tea", checked: true }]);
    await as(adult, (tx) => finishAsShopper(tx, finish(finished.tripId)));
    const deleted = await quickList("Gone soon", []);
    await as(adult, (tx) => deleteList(tx, deleted.listId));
    expect(await as(partner, (tx) => listEnded(tx, finished.listId))).toBe("finished");
    expect(await as(partner, (tx) => listEnded(tx, deleted.listId))).toBe("deleted");
    expect(await as(partner, (tx) => listEnded(tx, mainListId))).toBeNull();
    // Another house's list is none of their business.
    expect(await as(other, (tx) => listEnded(tx, finished.listId))).toBeNull();
    expect(await as(adult, (tx) => listEnded(tx, "not an id"))).toBeNull();
  });

  it("005 AC-4.3 a quick list's unchecked items go to the chosen recurring list, skipping names already there", async () => {
    const mainTrip = (await as(adult, (tx) => getCurrentTrip(tx, mainListId))).trip.id;
    await as(adult, (tx) => addItem(tx, { tripId: mainTrip, name: "Napkins" }));
    const { tripId, itemIds } = await quickList("Birthday", [
      { name: "Cake", checked: true },
      { name: "Candles", quantity: "12" },
      { name: " napkins " },
      { name: "Balloons" },
    ]);
    await as(adult, (tx) =>
      finishAsShopper(
        tx,
        finish(tripId, {
          moveToListId: mainListId,
          // Balloons left out.
          carryOverItemIds: [itemIds.Candles, itemIds[" napkins "], itemIds.Cake],
        }),
      ),
    );
    const main = await as(adult, (tx) => getCurrentTrip(tx, mainListId));
    const items = main.groups.flatMap((group) => group.items);
    expect(items.map((item) => item.name).sort()).toEqual(["Candles", "Napkins"]);
    // As it was (quantity); added by whoever finished, as carried-over items are.
    expect(items.find((item) => item.name === "Candles")).toMatchObject({
      quantity: "12",
      createdBy: adult.memberId,
    });
  });

  it("only a quick list moves items, and only to a recurring list of the house", async () => {
    const mainTrip = (await as(adult, (tx) => getCurrentTrip(tx, mainListId))).trip.id;
    const { item } = await as(adult, (tx) => addItem(tx, { tripId: mainTrip, name: "Soap" }));
    await as(adult, (tx) => setChecked(tx, item.id, true));
    await expect(
      as(adult, (tx) => finishAsShopper(tx, finish(mainTrip, { moveToListId: mainListId }))),
    ).rejects.toEqual(refusal("invalid"));

    const theirs = (await as(other, (tx) => listLists(tx))).find((list) => list.isMain)!.id;
    const { tripId, itemIds } = await quickList("Hardware", [
      { name: "Nails", checked: true },
      { name: "Glue" },
    ]);
    await expect(
      as(adult, (tx) =>
        finishAsShopper(
          tx,
          finish(tripId, { moveToListId: theirs, carryOverItemIds: [itemIds.Glue] }),
        ),
      ),
    ).rejects.toEqual(refusal("not-found"));
    // Nothing was finished: it all rolled back.
    const { rows } = await sql<{ finished_at: Date | null }>`
      select finished_at from shopping.trips where id = ${tripId}`.execute(fixtures.db);
    expect(rows[0]!.finished_at).toBeNull();
  });

  it("005 AC-4.4 a deleted quick list comes back from Deleted", async () => {
    const { listId, tripId } = await quickList("Camping", [{ name: "Matches" }]);
    await as(adult, (tx) => deleteList(tx, listId));
    expect((await as(adult, (tx) => listLists(tx))).map((list) => list.id)).not.toContain(listId);
    expect(await as(adult, (tx) => listDeleted(tx))).toContainEqual(
      expect.objectContaining({ id: listId, kind: "quick", name: "Camping" }),
    );
    await as(adult, (tx) => restoreList(tx, listId));
    const trip = await as(adult, (tx) => getCurrentTrip(tx, listId));
    expect(trip.trip.id).toBe(tripId);
    expect(await names(listId)).toEqual(["Matches"]);
  });
});

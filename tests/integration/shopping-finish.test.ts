import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import { withUserTransaction } from "@/lib/db/transaction";
import { createStore } from "@/modules/finance";
import {
  addItem,
  getCurrentTrip,
  finishTrip,
  setChecked,
  setGoing,
  setUpHouseShopping,
  ShoppingError,
} from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { finishAsShopper } from "./finish-as-shopper";

// Spec 005, T011: finishing a trip in the shopping module (research R4):
// the expenses through finance, the trip archived and the next list started,
// in one change.

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let adult: MoneyMember;
let partner: TestMember;
let other: MoneyMember;
let store: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

async function currentTripOf(listId: string): Promise<string> {
  const { rows } = await sql<{ id: string }>`
    select id from shopping.trips
    where list_id = ${listId} and finished_at is null and deleted_at is null`.execute(fixtures.db);
  return rows[0]!.id;
}

/** A recurring list in the money category given, with its current trip and regular items. */
async function recurringList(
  member: MoneyMember,
  name: string,
  regulars: { name: string; group: string; quantity?: string; notMust?: boolean }[] = [],
): Promise<{ listId: string; tripId: string }> {
  const listId = randomUUID();
  await sql`
    insert into shopping.lists (id, house_id, kind, name, category_id)
    values (${listId}, ${member.houseId}, 'recurring', ${name},
      ${member.categories.supermarket!})`.execute(fixtures.db);
  await sql`insert into shopping.trips (house_id, list_id) values (${member.houseId}, ${listId})`.execute(
    fixtures.db,
  );
  for (const [order, regular] of regulars.entries()) {
    await sql`
      insert into shopping.regular_items
        (house_id, list_id, name, group_key, default_quantity, is_not_must, sort_order)
      values (${member.houseId}, ${listId}, ${regular.name}, ${regular.group},
        ${regular.quantity ?? null}, ${regular.notMust ?? false}, ${order})`.execute(fixtures.db);
  }
  return { listId, tripId: await currentTripOf(listId) };
}

/** Adds the names to the trip and checks those marked; returns their ids by name. */
async function fill(
  member: TestMember,
  tripId: string,
  items: { name: string; checked?: boolean; quantity?: string; note?: string }[],
): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const item of items) {
    const { item: added } = await as(member, (tx) =>
      addItem(tx, {
        tripId,
        name: item.name,
        ...(item.quantity ? { quantity: item.quantity } : {}),
        ...(item.note ? { note: item.note } : {}),
      }),
    );
    if (item.checked) await as(member, (tx) => setChecked(tx, added.id, true));
    ids[item.name] = added.id;
  }
  return ids;
}

const finish = (overrides: Record<string, unknown>) => ({
  storeId: store,
  mustAmount: "412.30",
  notMustAmount: "58.90",
  carryOverItemIds: [],
  ...overrides,
});

async function expensesOf(tripId: string) {
  const { rows } = await sql<{
    id: string;
    amount: string;
    is_must: boolean;
    category_id: string;
    store_id: string;
    paid_by: string;
    paid_on: string;
    description: string | null;
    deleted_at: Date | null;
  }>`
    select id, amount, is_must, category_id, store_id, paid_by, paid_on::text, description,
      deleted_at
    from finance.expenses where source = 'shopping' and source_id = ${tripId}
    order by is_must desc`.execute(fixtures.db);
  return rows;
}

async function tripRow(tripId: string) {
  const { rows } = await sql<Record<string, unknown>>`
    select * from shopping.trips where id = ${tripId}`.execute(fixtures.db);
  return rows[0]!;
}

async function nextItems(member: TestMember, listId: string) {
  const trip = await as(member, (tx) => getCurrentTrip(tx, listId));
  return trip.groups.flatMap((group) =>
    group.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      note: item.note,
      isNotMust: item.isNotMust,
      carriedOver: item.carriedOver,
    })),
  );
}

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Finishing house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
  other = await fixtures.moneyHouse("Other finishing house");
  await as(adult, (tx) => setUpHouseShopping(tx));
  store = await as(adult, (tx) => createStore(tx, "Shufersal"));
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(() => fixtures.cleanUp());

describe("finishTrip (research R4)", () => {
  it("005 AC-2.5 finishing creates the expenses, archives the trip and starts the next list in one change", async () => {
    const { listId, tripId } = await recurringList(adult, "Weekly", [
      { name: "Milk", group: "dairy", quantity: "2" },
    ]);
    await fill(adult, tripId, [
      { name: "Milk", checked: true },
      { name: "Bread", checked: true },
    ]);
    // The partner is the one going shopping: only they can finish (AC-2.4).
    await sql`
      update shopping.trips set going_by = ${partner.memberId}, going_since = now()
      where id = ${tripId}`.execute(fixtures.db);

    const finished = await as(partner, (tx) =>
      finishTrip(tx, finish({ tripId, newStoreName: "  Rami   Levy ", storeId: undefined })),
    );

    const [must, notMust] = await expensesOf(tripId);
    const { rows: stores } = await sql<{ id: string }>`
      select id from finance.stores where house_id = ${adult.houseId} and name = 'Rami Levy'`.execute(
      fixtures.db,
    );
    expect(stores).toHaveLength(1);
    expect([must, notMust].map((expense) => [Number(expense!.amount), expense!.is_must])).toEqual([
      [41230, true],
      [5890, false],
    ]);
    for (const expense of [must!, notMust!]) {
      expect(expense).toMatchObject({
        category_id: adult.categories.supermarket,
        store_id: stores[0]!.id,
        paid_by: partner.memberId,
        deleted_at: null,
      });
    }
    expect(finished).toMatchObject({ mustExpenseId: must!.id, notMustExpenseId: notMust!.id });

    const trip = await tripRow(tripId);
    expect(trip.finished_at).toBeInstanceOf(Date);
    expect(trip).toMatchObject({
      finished_by: partner.memberId,
      store_id: stores[0]!.id,
      category_id: adult.categories.supermarket,
      must_expense_id: must!.id,
      not_must_expense_id: notMust!.id,
      going_by: null,
      going_since: null,
    });
    expect(Number(trip.must_amount)).toBe(41230);
    expect(Number(trip.not_must_amount)).toBe(5890);

    // The next list: the regular items, nothing carried over.
    expect(finished.nextTripId).toBe(await currentTripOf(listId));
    expect(finished.nextTripId).not.toBe(tripId);
    expect(await nextItems(adult, listId)).toEqual([
      { name: "Milk", quantity: "2", note: null, isNotMust: false, carriedOver: false },
    ]);
  });

  it("005 AC-2.5 a forced failure at the last step leaves nothing changed", async () => {
    const { listId, tripId } = await recurringList(adult, "Failing", [
      { name: "Eggs", group: "dairy" },
    ]);
    await fill(adult, tripId, [{ name: "Eggs", checked: true }]);
    // The next trip can't start: a trigger made for this test only.
    await sql`
      create function public.test_refuse_trip() returns trigger language plpgsql as $$
      begin raise exception 'test: no next trip'; end; $$`.execute(fixtures.db);
    await sql
      .raw(
        `
      create trigger test_refuse_trip before insert on shopping.trips
      for each row when (new.list_id = '${listId}') execute function public.test_refuse_trip()`,
      )
      .execute(fixtures.db);
    try {
      await expect(
        as(adult, (tx) =>
          finishAsShopper(tx, finish({ tripId, storeId: undefined, newStoreName: "Never added" })),
        ),
      ).rejects.toThrow("test: no next trip");
    } finally {
      await sql`drop trigger test_refuse_trip on shopping.trips`.execute(fixtures.db);
      await sql`drop function public.test_refuse_trip()`.execute(fixtures.db);
    }

    expect(await expensesOf(tripId)).toEqual([]);
    expect(await tripRow(tripId)).toMatchObject({ finished_at: null, store_id: null });
    expect(await currentTripOf(listId)).toBe(tripId);
    const { rows: stores } = await sql`
      select id from finance.stores where house_id = ${adult.houseId} and name = 'Never added'`.execute(
      fixtures.db,
    );
    expect(stores).toEqual([]);
  });

  it("005 AC-2.6 a trip with both amounts 0 is refused and stays open", async () => {
    const { listId, tripId } = await recurringList(adult, "Free");
    await fill(adult, tripId, [{ name: "Samples", checked: true }]);

    await expect(
      as(adult, (tx) => finishAsShopper(tx, finish({ tripId, mustAmount: "0", notMustAmount: 0 }))),
    ).rejects.toBeInstanceOf(ZodError);

    expect(await expensesOf(tripId)).toEqual([]);
    expect((await tripRow(tripId)).finished_at).toBeNull();
    expect(await currentTripOf(listId)).toBe(tripId);
  });

  it("005 AC-2.4 only the adult going shopping can finish the trip", async () => {
    const { listId, tripId } = await recurringList(adult, "Who finishes");
    await fill(adult, tripId, [{ name: "Grapes", checked: true }]);

    // Nobody is going: nobody can finish, not even an admin.
    await expect(as(adult, (tx) => finishTrip(tx, finish({ tripId })))).rejects.toEqual(
      new ShoppingError("not-going"),
    );
    // Someone else is going: still refused.
    await as(partner, (tx) => setGoing(tx, tripId, true));
    await expect(as(adult, (tx) => finishTrip(tx, finish({ tripId })))).rejects.toEqual(
      new ShoppingError("not-going"),
    );
    expect(await expensesOf(tripId)).toEqual([]);
    expect(await currentTripOf(listId)).toBe(tripId);

    // The one going finishes.
    await as(partner, (tx) => finishTrip(tx, finish({ tripId })));
    expect((await tripRow(tripId)).finished_by).toBe(partner.memberId);
  });

  it("005 AC-2.5 each expense gets its own description, and an empty one none", async () => {
    const { tripId } = await recurringList(adult, "Described");
    await fill(adult, tripId, [{ name: "Cheese", checked: true }]);
    await as(adult, (tx) =>
      finishAsShopper(
        tx,
        finish({ tripId, mustDescription: "  קניות ", notMustDescription: "קניות שטויות" }),
      ),
    );
    expect((await expensesOf(tripId)).map((expense) => expense.description)).toEqual([
      "קניות",
      "קניות שטויות",
    ]);

    const second = await recurringList(adult, "Undescribed");
    await fill(adult, second.tripId, [{ name: "Cheese", checked: true }]);
    await as(adult, (tx) =>
      finishAsShopper(tx, finish({ tripId: second.tripId, mustDescription: "" })),
    );
    expect((await expensesOf(second.tripId)).map((expense) => expense.description)).toEqual([
      null,
      null,
    ]);
  });

  it("005 AC-2.6 one amount of 0 creates only the other expense", async () => {
    const { tripId } = await recurringList(adult, "Half");
    await fill(adult, tripId, [{ name: "Wine", checked: true }]);
    const finished = await as(adult, (tx) =>
      finishAsShopper(tx, finish({ tripId, mustAmount: "0", notMustAmount: "79.90" })),
    );
    expect(finished.mustExpenseId).toBeNull();
    expect((await expensesOf(tripId)).map((expense) => Number(expense.amount))).toEqual([7990]);
  });

  it("005 AC-2.7 the next list is the regular items plus the carried-over ones, each once", async () => {
    const { listId, tripId } = await recurringList(adult, "Carry", [
      { name: "Milk", group: "dairy", quantity: "2" },
      { name: "Bread", group: "bakery" },
      { name: "Chocolate", group: "snacks", notMust: true },
    ]);
    const ids = await fill(adult, tripId, [
      { name: "Bread", checked: true },
      // Unchecked: carried over (milk is also a regular item: once, as carried).
      { name: "milk", quantity: "3", note: "Low fat" },
      { name: "Batteries", note: "AA" },
      // Unchecked but unticked: not carried.
      { name: "Candles" },
      // Checked: never carried, even if asked.
      { name: "Apples", checked: true },
    ]);

    await as(adult, (tx) =>
      finishAsShopper(
        tx,
        finish({
          tripId,
          carryOverItemIds: [ids.milk, ids.Batteries, ids.Apples, ids.Batteries, randomUUID()],
        }),
      ),
    );

    const items = await nextItems(adult, listId);
    expect(items.map((item) => item.name).sort()).toEqual(
      ["Batteries", "Bread", "Chocolate", "Milk"].sort(),
    );
    // As carried over, by the regular item's name.
    expect(items).toContainEqual({
      name: "Milk",
      quantity: "3",
      note: "Low fat",
      isNotMust: false,
      carriedOver: true,
    });
    expect(items).toContainEqual({
      name: "Batteries",
      quantity: null,
      note: "AA",
      isNotMust: false,
      carriedOver: true,
    });
    expect(items).toContainEqual({
      name: "Chocolate",
      quantity: null,
      note: null,
      isNotMust: true,
      carriedOver: false,
    });
    // The carried "milk" is linked to the regular item Milk.
    const { rows } = await sql<{ regular: string | null }>`
      select i.regular_item_id as regular from shopping.trip_items i
      join shopping.trips t on t.id = i.trip_id
      where t.list_id = ${listId} and t.finished_at is null and i.name = 'Milk'`.execute(
      fixtures.db,
    );
    const { rows: regular } = await sql<{ id: string }>`
      select id from shopping.regular_items where list_id = ${listId} and name = 'Milk'`.execute(
      fixtures.db,
    );
    expect(rows[0]!.regular).toBe(regular[0]!.id);
  });

  it("005 AC-2.5 a trip finished at 00:30 Israel time gets the new day", async () => {
    const { tripId } = await recurringList(adult, "Midnight");
    await fill(adult, tripId, [{ name: "Milk", checked: true }]);
    // 22:30 UTC on 13 March 2027 is 00:30 on 14 March in Israel (UTC+2).
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-13T22:30:00Z") });
    await as(adult, (tx) => finishAsShopper(tx, finish({ tripId })));
    vi.useRealTimers();
    expect((await expensesOf(tripId)).map((expense) => expense.paid_on)).toEqual([
      "2027-03-14",
      "2027-03-14",
    ]);
  });

  it("refuses a finished trip, a trip with nothing checked, and another house's trip", async () => {
    const { tripId } = await recurringList(adult, "Refusals");
    await fill(adult, tripId, [{ name: "Unchecked" }]);
    await expect(as(adult, (tx) => finishAsShopper(tx, finish({ tripId })))).rejects.toEqual(
      new ShoppingError("nothing-checked"),
    );
    // Only removed items checked counts as nothing.
    const ids = await fill(adult, tripId, [{ name: "Removed", checked: true }]);
    await sql`update shopping.trip_items set deleted_at = now() where id = ${ids.Removed}`.execute(
      fixtures.db,
    );
    await expect(as(adult, (tx) => finishAsShopper(tx, finish({ tripId })))).rejects.toEqual(
      new ShoppingError("nothing-checked"),
    );

    await fill(adult, tripId, [{ name: "Checked", checked: true }]);
    await expect(as(other, (tx) => finishAsShopper(tx, finish({ tripId })))).rejects.toEqual(
      new ShoppingError("not-found"),
    );
    await as(adult, (tx) => finishAsShopper(tx, finish({ tripId })));
    await expect(as(adult, (tx) => finishAsShopper(tx, finish({ tripId })))).rejects.toEqual(
      new ShoppingError("already-finished"),
    );
    expect(await expensesOf(tripId)).toHaveLength(2);
  });

  it("refuses another house's store, a bad amount, and a store given twice or not at all", async () => {
    const { tripId } = await recurringList(adult, "Inputs");
    await fill(adult, tripId, [{ name: "Item", checked: true }]);
    const otherStore = await as(other, (tx) => createStore(tx, "Their store"));
    await expect(
      as(adult, (tx) => finishAsShopper(tx, finish({ tripId, storeId: otherStore }))),
      // As for any expense, finance calls another house's store invalid.
    ).rejects.toEqual(new ShoppingError("invalid"));
    for (const amount of ["-1", "1.234", "10000000", "abc", "", -1, 1.5, 1_000_000_000]) {
      await expect(
        as(adult, (tx) => finishAsShopper(tx, finish({ tripId, mustAmount: amount }))),
      ).rejects.toBeInstanceOf(ZodError);
    }
    // A store and a new store name together, or neither, or an empty new name, is refused.
    for (const store of [
      { newStoreName: "Both" },
      { storeId: undefined },
      { storeId: undefined, newStoreName: "   " },
      { storeId: undefined, newStoreName: "x".repeat(41) },
    ]) {
      await expect(
        as(adult, (tx) => finishAsShopper(tx, finish({ tripId, ...store }))),
      ).rejects.toBeInstanceOf(ZodError);
    }
    expect(await expensesOf(tripId)).toEqual([]);
    expect((await tripRow(tripId)).finished_at).toBeNull();
  });

  it("a list's own category is used; a list without one uses the category given", async () => {
    // A recurring list ignores a category given.
    const { tripId } = await recurringList(adult, "Own category");
    await fill(adult, tripId, [{ name: "Item", checked: true }]);
    await as(adult, (tx) =>
      finishAsShopper(tx, finish({ tripId, categoryId: adult.categories.home_maintenance })),
    );
    expect((await expensesOf(tripId)).map((expense) => expense.category_id)).toEqual([
      adult.categories.supermarket,
      adult.categories.supermarket,
    ]);

    // A list without a category (a house with no Supermarket category) needs one.
    const { listId, tripId: bare } = await recurringList(adult, "No category");
    await sql`update shopping.lists set category_id = null where id = ${listId}`.execute(
      fixtures.db,
    );
    await fill(adult, bare, [{ name: "Item", checked: true }]);
    await expect(as(adult, (tx) => finishAsShopper(tx, finish({ tripId: bare })))).rejects.toEqual(
      new ShoppingError("invalid"),
    );
    // Another house's category is refused.
    await expect(
      as(adult, (tx) =>
        finishAsShopper(tx, finish({ tripId: bare, categoryId: other.categories.supermarket })),
      ),
    ).rejects.toBeInstanceOf(ShoppingError);
    await as(adult, (tx) =>
      finishAsShopper(tx, finish({ tripId: bare, categoryId: adult.categories.home_maintenance })),
    );
    expect((await expensesOf(bare)).map((expense) => expense.category_id)).toEqual([
      adult.categories.home_maintenance,
      adult.categories.home_maintenance,
    ]);
    expect((await tripRow(bare)).category_id).toBe(adult.categories.home_maintenance);
  });

  it("a member who has left the house can't finish a trip", async () => {
    const leaver = await fixtures.removedMemberWithLogin(adult.houseId, "Left");
    const { tripId } = await recurringList(adult, "Leaver");
    await fill(adult, tripId, [{ name: "Item", checked: true }]);
    await expect(as(leaver, (tx) => finishAsShopper(tx, finish({ tripId })))).rejects.toEqual(
      new ShoppingError("not-allowed"),
    );
    expect((await tripRow(tripId)).finished_at).toBeNull();
  });

  it("005 AC-2.7 a regular item renamed mid-trip and carried over is on the next list once, by its new name", async () => {
    const { listId, tripId } = await recurringList(adult, "Renamed", [
      { name: "Milk", group: "dairy" },
      { name: "Bread", group: "bakery" },
    ]);
    // On the trip from the regular items (as the previous finish put them there).
    const { rows: regulars } = await sql<{ id: string; name: string }>`
      select id, name from shopping.regular_items where list_id = ${listId}`.execute(fixtures.db);
    const regularId = (name: string) => regulars.find((each) => each.name === name)!.id;
    const ids: Record<string, string> = {};
    for (const name of ["Milk", "Bread"]) {
      const { item } = await as(adult, (tx) =>
        addItem(tx, { tripId, name, regularItemId: regularId(name) }),
      );
      ids[name] = item.id;
    }
    await fill(adult, tripId, [{ name: "Eggs", checked: true }]);
    // Milk is renamed; Bread is removed from the regular items and added again.
    await sql`update shopping.regular_items set name = 'Oat milk' where id = ${regularId("Milk")}`.execute(
      fixtures.db,
    );
    await sql`update shopping.regular_items set deleted_at = now() where id = ${regularId("Bread")}`.execute(
      fixtures.db,
    );
    await sql`
      insert into shopping.regular_items (house_id, list_id, name, group_key, sort_order)
      values (${adult.houseId}, ${listId}, 'Bread', 'bakery', 5)`.execute(fixtures.db);

    await as(adult, (tx) =>
      finishAsShopper(tx, finish({ tripId, carryOverItemIds: [ids.Milk, ids.Bread] })),
    );

    const { rows } = await sql<{ name: string; regular: string; carried: boolean }>`
      select i.name, r.name as regular, i.carried_over as carried
      from shopping.trip_items i
      join shopping.trips t on t.id = i.trip_id
      join shopping.regular_items r on r.id = i.regular_item_id
      where t.list_id = ${listId} and t.finished_at is null and i.deleted_at is null
        and r.deleted_at is null
      order by i.name`.execute(fixtures.db);
    expect(rows).toEqual([
      { name: "Bread", regular: "Bread", carried: true },
      { name: "Oat milk", regular: "Oat milk", carried: true },
    ]);
    expect((await nextItems(adult, listId)).map((item) => item.name).sort()).toEqual([
      "Bread",
      "Oat milk",
    ]);
  });
});

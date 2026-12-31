import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser, type Transaction } from "@/lib/db/transaction";
import * as shopping from "@/modules/shopping";
import { ShoppingError } from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { finishAsShopper } from "./finish-as-shopper";

// Spec 005, T020 (SC-005, SC-006; AC-8.1, AC-8.3): every shopping command and
// query, tried as an admin and an adult of the house (all succeed), as a
// member of another house (nothing found, nothing changed), and as a newcomer
// and a removed member (all refused). Then the audit log: every change is
// there with who made it. Live updates (AC-8.2) are in realtime.test.ts.

type MoneyMember = TestMember & { categories: Record<string, string> };

const fixtures = new Fixtures();
let house: MoneyMember;
let admin: MoneyMember;
let adult: TestMember;
let otherHouse: MoneyMember;
let removed: TestMember;
let newcomer: SignedInUser;

const as = <R>(user: SignedInUser, step: (tx: Transaction) => Promise<R>) =>
  withUserTransaction(user, step, fixtures.db);
const unique = () => Math.random().toString(36).slice(2, 8);

/** One of everything in a house, made by `by`: the ids every check uses. */
type Records = {
  mainList: string;
  list: string;
  trip: string;
  item: string;
  regular: string;
  quickList: string;
  finishedTrip: string;
  /** The house's recurring lists other than Supermarket, in their order. */
  recurring: string[];
};

async function recordsIn(by: TestMember, categories: Record<string, string>): Promise<Records> {
  return as(by.user, async (tx) => {
    const mainList = (await shopping.listLists(tx)).find((list) => list.isMain)!.id;
    const list = await shopping.createList(tx, {
      name: `Pharmacy ${unique()}`,
      categoryId: categories.health,
    });
    const { trip } = await shopping.getCurrentTrip(tx, list);
    const { item } = await shopping.addItem(tx, { tripId: trip.id, name: "Plasters" });
    const regular = await shopping.saveRegularItem(tx, {
      listId: list,
      name: "Vitamins",
      group: "personal_care",
    });
    // A quick list, finished: its trip is in the history.
    const quickList = await shopping.createQuickList(tx, { name: "" });
    const quickTrip = (await shopping.getCurrentTrip(tx, quickList)).trip.id;
    const bought = await shopping.addItem(tx, { tripId: quickTrip, name: "Batteries" });
    await shopping.setChecked(tx, bought.item.id, true);
    await finishAsShopper(tx, {
      tripId: quickTrip,
      newStoreName: `Store ${unique()}`,
      mustAmount: "12.50",
      notMustAmount: "0",
      categoryId: categories.supermarket,
    });
    const recurring = (await shopping.listLists(tx))
      .filter((each) => each.kind === "recurring" && !each.isMain)
      .map((each) => each.id);
    return {
      mainList,
      list,
      trip: trip.id,
      item: item.id,
      regular,
      quickList,
      finishedTrip: quickTrip,
      recurring,
    };
  });
}

/** Every read of one record, by name. */
const reads: Record<string, (tx: Transaction, r: Records) => Promise<unknown>> = {
  getCurrentTrip: (tx, r) => shopping.getCurrentTrip(tx, r.list),
  getListSettings: (tx, r) => shopping.getListSettings(tx, r.list),
  getTrip: (tx, r) => shopping.getTrip(tx, r.finishedTrip),
};

/** Every list, which for another house must never contain these records. */
const lists: Record<string, (tx: Transaction, r: Records) => Promise<unknown>> = {
  listLists: (tx) => shopping.listLists(tx),
  listDeleted: (tx) => shopping.listDeleted(tx),
  goingShopping: (tx) => shopping.goingShopping(tx),
  listTrips: (tx) => shopping.listTrips(tx),
  listTripsOfList: (tx, r) => shopping.listTrips(tx, { listId: r.quickList }),
  listEnded: (tx, r) => shopping.listEnded(tx, r.quickList),
  suggestItems: (tx, r) => shopping.suggestItems(tx, r.list, "Pl"),
};

/**
 * Every change, in an order that works when run by an adult of the house
 * (each one valid after the ones before it).
 */
const changes: [
  string,
  (tx: Transaction, r: Records, cats: Record<string, string>) => Promise<unknown>,
][] = [
  ["addItem", (tx, r) => shopping.addItem(tx, { tripId: r.trip, name: "Bandages" })],
  ["addItems", (tx, r) => shopping.addItems(tx, { tripId: r.trip, lines: ["Gauze", "2 Tape"] })],
  ["updateItem", (tx, r) => shopping.updateItem(tx, { itemId: r.item, quantity: "2" })],
  ["setChecked", (tx, r) => shopping.setChecked(tx, r.item, true)],
  ["setCheckedOff", (tx, r) => shopping.setChecked(tx, r.item, false)],
  ["removeItem", (tx, r) => shopping.removeItem(tx, r.item)],
  ["restoreItem", (tx, r) => shopping.restoreItem(tx, r.item)],
  [
    "saveRegularItem",
    (tx, r) =>
      shopping.saveRegularItem(tx, {
        listId: r.list,
        regularItemId: r.regular,
        name: "Vitamin D",
        group: "personal_care",
      }),
  ],
  ["moveRegularItem", (tx, r) => shopping.moveRegularItem(tx, r.list, r.regular, 1)],
  ["reorderRegularItems", (tx, r) => shopping.reorderRegularItems(tx, r.list, [r.regular])],
  ["removeRegularItem", (tx, r) => shopping.removeRegularItem(tx, r.regular)],
  [
    "updateList",
    (tx, r) => shopping.updateList(tx, { listId: r.list, name: `Chemist ${unique()}` }),
  ],
  ["moveList", (tx, r) => shopping.moveList(tx, r.list, -1)],
  ["reorderLists", (tx, r) => shopping.reorderLists(tx, r.recurring)],
  ["setGoing", (tx, r) => shopping.setGoing(tx, r.trip, true)],
  ["setNotGoing", (tx, r) => shopping.setGoing(tx, r.trip, false)],
  ["setCheckedAgain", (tx, r) => shopping.setChecked(tx, r.item, true)],
  [
    "finishTrip",
    (tx, r) =>
      finishAsShopper(tx, {
        tripId: r.trip,
        newStoreName: `Store ${unique()}`,
        mustAmount: "30",
        notMustAmount: "4.90",
      }),
  ],
  ["deleteList", (tx, r) => shopping.deleteList(tx, r.list)],
  ["restoreList", (tx, r) => shopping.restoreList(tx, r.list)],
  [
    "moveListsToCategory",
    (tx, _r, cats) => shopping.moveListsToCategory(tx, cats.gifts_events, cats.leisure),
  ],
];

/** Changes that make something new: for another house they may only touch its own house. */
const creates: [string, (tx: Transaction, cats: Record<string, string>) => Promise<unknown>][] = [
  [
    "createList",
    (tx, cats) => shopping.createList(tx, { name: `New ${unique()}`, categoryId: cats.health }),
  ],
  ["createQuickList", (tx) => shopping.createQuickList(tx, { name: `Quick ${unique()}` })],
  ["setUpHouseShopping", (tx) => shopping.setUpHouseShopping(tx)],
];

/** A fingerprint of every whole row of a house's shopping, to prove nothing changed. */
async function fingerprint(houseId: string): Promise<string> {
  const { rows } = await sql<{ t: string }>`
    select string_agg(t, '|' order by t) as t from (
      select 'l' || to_jsonb(l)::text as t from shopping.lists l where house_id = ${houseId}
      union all select 't' || to_jsonb(t)::text from shopping.trips t where house_id = ${houseId}
      union all select 'i' || to_jsonb(i)::text from shopping.trip_items i where house_id = ${houseId}
      union all select 'r' || to_jsonb(r)::text
        from shopping.regular_items r where house_id = ${houseId}
    ) everything`.execute(fixtures.db);
  return rows[0]?.t ?? "";
}

let records: Records;

beforeAll(async () => {
  requireSupabaseApi();
  house = await fixtures.moneyHouse("Shopping access house");
  await sql`update identity.members set role = 'admin' where id = ${house.memberId}`.execute(
    fixtures.db,
  );
  admin = house;
  adult = await fixtures.memberWithLogin(house.houseId, "adult", "Shopping access adult");
  otherHouse = await fixtures.moneyHouse("Other shopping access house");
  removed = await fixtures.removedMemberWithLogin(house.houseId, "Removed from shopping");
  newcomer = await fixtures.loginWithoutHouse();
  await as(admin.user, (tx) => shopping.setUpHouseShopping(tx));
  await as(otherHouse.user, (tx) => shopping.setUpHouseShopping(tx));
  records = await recordsIn(admin, house.categories);
});

afterAll(() => fixtures.cleanUp());

describe("who can do what with shopping", () => {
  it("005 AC-8.1 admins and adults can do every shopping action", async () => {
    for (const person of [adult, admin]) {
      const own = await recordsIn(person, house.categories);
      for (const [name, read] of Object.entries(reads)) {
        await expect(
          as(person.user, (tx) => read(tx, own)),
          name,
        ).resolves.toBeDefined();
      }
      for (const [name, list] of Object.entries(lists)) {
        await expect(
          as(person.user, (tx) => list(tx, own)).then(() => "ok"),
          name,
        ).resolves.toBe("ok");
      }
      for (const [name, change] of changes) {
        await expect(
          as(person.user, (tx) => change(tx, own, house.categories)).then(() => "ok"),
          name,
        ).resolves.toBe("ok");
      }
      for (const [name, create] of creates) {
        await expect(
          as(person.user, (tx) => create(tx, house.categories)).then(() => "ok"),
          name,
        ).resolves.toBe("ok");
      }
    }
    // The house's setup step is the admins' (AC-7.2).
    await expect(
      as(adult.user, (tx) => shopping.saveShoppingSetup(tx, { items: [] })),
    ).rejects.toEqual(new ShoppingError("not-allowed"));
    await expect(
      as(admin.user, (tx) => shopping.saveShoppingSetup(tx, { items: [] })).then(() => "ok"),
    ).resolves.toBe("ok");
  });

  it("005 AC-8.1 no command or query reaches another house's shopping", async () => {
    const before = await fingerprint(house.houseId);
    for (const [name, read] of Object.entries(reads)) {
      await expect(
        as(otherHouse.user, (tx) => read(tx, records)),
        name,
      ).rejects.toEqual(new ShoppingError("not-found"));
    }
    const ids = new Set(
      Object.values(records).flatMap((value) => (Array.isArray(value) ? value : [value])),
    );
    for (const [name, list] of Object.entries(lists)) {
      // Given another house's list: nothing of it, or refused as not found.
      const seen = JSON.stringify(
        await as(otherHouse.user, (tx) => list(tx, records)).catch((error: unknown) => {
          expect(error, name).toEqual(new ShoppingError("not-found"));
          return null;
        }),
      );
      for (const id of ids) expect(seen.includes(id), `${name} shows ${id}`).toBe(false);
    }
    // A finished list of another house reads as not there, not as "finished".
    expect(await as(otherHouse.user, (tx) => shopping.listEnded(tx, records.quickList))).toBe(null);
    for (const [name, change] of changes) {
      // Everything aimed at the other house's records is refused, as not found or not valid.
      const result = await as(otherHouse.user, (tx) => change(tx, records, house.categories)).then(
        () => "done",
        (error: unknown) => (error instanceof ShoppingError ? error.code : String(error)),
      );
      expect(["not-found", "invalid"], `${name}: ${result}`).toContain(result);
    }
    // A new list with the other house's category: refused.
    const refusal = await as(otherHouse.user, (tx) =>
      shopping.createList(tx, { name: `New ${unique()}`, categoryId: house.categories.health }),
    ).then(
      () => "done",
      (error: unknown) => (error instanceof ShoppingError ? error.code : String(error)),
    );
    expect(["not-found", "invalid"], `createList: ${refusal}`).toContain(refusal);
    // Anything else lands in one's own house.
    const quick = await as(otherHouse.user, (tx) =>
      shopping.createQuickList(tx, { name: `Quick ${unique()}` }),
    );
    await as(otherHouse.user, (tx) => shopping.setUpHouseShopping(tx));
    const { rows: placed } = await sql<{ house_id: string }>`
      select house_id from shopping.lists where id = ${quick}`.execute(fixtures.db);
    expect(placed).toEqual([{ house_id: otherHouse.houseId }]);
    expect(await fingerprint(house.houseId)).toBe(before);
  });

  it("005 AC-8.1 newcomers and removed members are refused everything", async () => {
    const before = await fingerprint(house.houseId);
    const refused = new ShoppingError("not-allowed");
    for (const user of [newcomer, removed.user]) {
      for (const [name, read] of Object.entries(reads)) {
        await expect(
          as(user, (tx) => read(tx, records)),
          name,
        ).rejects.toEqual(refused);
      }
      for (const [name, list] of Object.entries(lists)) {
        await expect(
          as(user, (tx) => list(tx, records)),
          name,
        ).rejects.toEqual(refused);
      }
      for (const [name, change] of changes) {
        await expect(
          as(user, (tx) => change(tx, records, house.categories)),
          name,
        ).rejects.toEqual(refused);
      }
      for (const [name, create] of creates) {
        await expect(
          as(user, (tx) => create(tx, house.categories)),
          name,
        ).rejects.toEqual(refused);
      }
      await expect(as(user, (tx) => shopping.saveShoppingSetup(tx, { items: [] }))).rejects.toEqual(
        refused,
      );
    }
    expect(await fingerprint(house.houseId)).toBe(before);
  });

  it("005 AC-8.1 the database refuses another house's shopping rows, whatever the app does", async () => {
    // Straight at the tables, as the other house's member (RLS): nothing seen, nothing changed.
    const before = await fingerprint(house.houseId);
    const seen = await as(otherHouse.user, async (tx) => ({
      lists: await tx
        .selectFrom("shopping.lists")
        .select("id")
        .where("house_id", "=", house.houseId)
        .execute(),
      trips: await tx
        .selectFrom("shopping.trips")
        .select("id")
        .where("house_id", "=", house.houseId)
        .execute(),
      items: await tx
        .selectFrom("shopping.trip_items")
        .select("id")
        .where("house_id", "=", house.houseId)
        .execute(),
      regulars: await tx
        .selectFrom("shopping.regular_items")
        .select("id")
        .where("house_id", "=", house.houseId)
        .execute(),
    }));
    expect(seen).toEqual({ lists: [], trips: [], items: [], regulars: [] });
    const changed = await as(otherHouse.user, (tx) =>
      tx
        .updateTable("shopping.trip_items")
        .set({ name: "Taken over" })
        .where("house_id", "=", house.houseId)
        .executeTakeFirst(),
    );
    expect(Number(changed.numUpdatedRows)).toBe(0);
    await expect(
      as(otherHouse.user, (tx) =>
        tx
          .insertInto("shopping.trip_items")
          .values({
            house_id: house.houseId,
            trip_id: records.trip,
            name: "Slipped in",
            group_key: "other",
          })
          .execute(),
      ),
    ).rejects.toThrow();
    expect(await fingerprint(house.houseId)).toBe(before);
  });

  it("005 AC-8.3 every shopping change is in the audit log with its actor", async () => {
    const person = await fixtures.memberWithLogin(house.houseId, "adult", "Audited shopper");
    const since = new Date();
    const own = await recordsIn(person, house.categories);
    for (const [, change] of changes) {
      await as(person.user, (tx) => change(tx, own, house.categories));
    }
    const until = new Date();
    const { rows } = await sql<{
      table_name: string;
      action: string;
      actors: string[];
      first: Date;
      last: Date;
    }>`
      select table_name, action, array_agg(distinct coalesce(actor_member_id::text, 'none')) as actors,
        min(at) as first, max(at) as last
      from platform.audit_log
      where house_id = ${house.houseId} and table_name like 'shopping.%' and at >= ${since}
      group by table_name, action`.execute(fixtures.db);
    const seen = new Map(rows.map((row) => [`${row.table_name} ${row.action}`, row.actors]));
    // When: every row is stamped with the time of the change (within this test).
    for (const row of rows) {
      expect(new Date(row.first).getTime()).toBeGreaterThanOrEqual(since.getTime() - 1000);
      expect(new Date(row.last).getTime()).toBeLessThanOrEqual(until.getTime() + 1000);
    }
    // Each kind of record, created, changed, deleted and restored, by this person.
    for (const expected of [
      "shopping.lists insert",
      "shopping.lists update",
      "shopping.lists soft_delete",
      "shopping.lists restore",
      "shopping.trips insert",
      "shopping.trips update",
      "shopping.trip_items insert",
      "shopping.trip_items update",
      "shopping.trip_items soft_delete",
      "shopping.trip_items restore",
      "shopping.regular_items insert",
      "shopping.regular_items update",
      "shopping.regular_items soft_delete",
    ]) {
      expect(seen.get(expected), expected).toEqual([person.memberId]);
    }
    // With what changed: the item's quantity, before and after.
    const { rows: quantity } = await sql<{
      before: { quantity: string | null };
      after: { quantity: string | null };
    }>`
      select before, after from platform.audit_log
      where table_name = 'shopping.trip_items' and row_id = ${own.item} and action = 'update'
        and (after ->> 'quantity') = '2'
      limit 1`.execute(fixtures.db);
    expect(quantity[0]).toMatchObject({ before: { quantity: null }, after: { quantity: "2" } });
  });
});

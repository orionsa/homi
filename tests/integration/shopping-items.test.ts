import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  addItem,
  getCurrentTrip,
  listLists,
  removeItem,
  restoreItem,
  setChecked,
  setUpHouseShopping,
  ShoppingError,
  suggestItems,
  updateItem,
} from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 005, T006: lists, the current trip, suggestions, and adding, changing,
// removing and checking items (contracts/shopping-module.md; research R3).

const fixtures = new Fixtures();
let adult: TestMember;
let partner: TestMember;
let leaver: TestMember;
let other: TestMember;
let mainList: string;
let otherList: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

async function currentTripOf(listId: string): Promise<string> {
  const { rows } = await sql<{ id: string }>`
    select id from shopping.trips
    where list_id = ${listId} and finished_at is null and deleted_at is null`.execute(fixtures.db);
  return rows[0]!.id;
}

/** A new recurring list with its current trip, written directly. */
async function recurringList(member: TestMember, name: string, order: number): Promise<string> {
  const id = randomUUID();
  await sql`
    insert into shopping.lists (id, house_id, kind, name, sort_order)
    values (${id}, ${member.houseId}, 'recurring', ${name}, ${order})`.execute(fixtures.db);
  await sql`insert into shopping.trips (house_id, list_id) values (${member.houseId}, ${id})`.execute(
    fixtures.db,
  );
  return id;
}

/** Items put straight on a trip, as if added earlier: name and group. */
async function putOn(member: TestMember, tripId: string, items: [string, string][]): Promise<void> {
  for (const [name, group] of items) {
    await sql`
      insert into shopping.trip_items (house_id, trip_id, name, group_key)
      values (${member.houseId}, ${tripId}, ${name}, ${group})`.execute(fixtures.db);
  }
}

/** Finishes the list's current trip directly and starts the next one, as finishTrip will. */
async function finishDirectly(member: TestMember, listId: string): Promise<string> {
  const tripId = await currentTripOf(listId);
  await sql`
    update shopping.trips
    set finished_at = now(), finished_by = ${member.memberId}, store_id = ${randomUUID()},
      must_amount = 0, not_must_amount = 0
    where id = ${tripId}`.execute(fixtures.db);
  await sql`insert into shopping.trips (house_id, list_id) values (${member.houseId}, ${listId})`.execute(
    fixtures.db,
  );
  return tripId;
}

/** A past trip of the list with these items, finished. */
async function pastTrip(member: TestMember, listId: string, items: [string, string][]) {
  await putOn(member, await currentTripOf(listId), items);
  await finishDirectly(member, listId);
}

async function mainListOf(member: TestMember): Promise<string> {
  await as(member, (tx) => setUpHouseShopping(tx));
  const { rows } = await sql<{ id: string }>`
    select id from shopping.lists where house_id = ${member.houseId} and is_main`.execute(
    fixtures.db,
  );
  return rows[0]!.id;
}

const tripOf = (member: TestMember, listId: string) =>
  as(member, (tx) => getCurrentTrip(tx, listId));

const itemNames = async (member: TestMember, listId: string) =>
  (await tripOf(member, listId)).groups.flatMap((group) => group.items.map((item) => item.name));

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Shopping items house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
  leaver = await fixtures.memberWithLogin(adult.houseId, "adult", "Leaver");
  other = await fixtures.moneyHouse("Other shopping house");
  mainList = await mainListOf(adult);
  otherList = await mainListOf(other);
});

afterAll(() => fixtures.cleanUp());

describe("lists and the current trip", () => {
  it("005 AC-1.1 lists come main first, each with its item count", async () => {
    const market = await recurringList(adult, "Market", 2);
    const pharmacy = await recurringList(adult, "Pharmacy", 1);
    const gone = await recurringList(adult, "Gone", 0);
    await sql`update shopping.lists set deleted_at = now() where id = ${gone}`.execute(fixtures.db);
    const quick = randomUUID();
    const done = randomUUID();
    await sql`
      insert into shopping.lists (id, house_id, kind, name, archived_at)
      values (${quick}, ${adult.houseId}, 'quick', 'Party', null),
        (${done}, ${adult.houseId}, 'quick', 'Old party', now())`.execute(fixtures.db);
    await sql`insert into shopping.trips (house_id, list_id) values (${adult.houseId}, ${quick})`.execute(
      fixtures.db,
    );

    const tripId = await currentTripOf(pharmacy);
    await as(adult, (tx) => addItem(tx, { tripId, name: "Plasters" }));
    const { item } = await as(adult, (tx) => addItem(tx, { tripId, name: "Sun cream" }));
    await as(adult, (tx) => removeItem(tx, item.id));

    const lists = await as(adult, (tx) => listLists(tx));
    expect(lists.map((list) => [list.name, list.kind, list.isMain])).toEqual([
      [null, "recurring", true],
      ["Pharmacy", "recurring", false],
      ["Market", "recurring", false],
      ["Party", "quick", false],
    ]);
    expect(lists.find((list) => list.id === pharmacy)).toMatchObject({
      currentTripId: tripId,
      itemCount: 1,
    });
    expect(lists.find((list) => list.id === market)?.itemCount).toBe(0);
    // Another house sees only its own lists.
    expect((await as(other, (tx) => listLists(tx))).map((list) => list.id)).toEqual([otherList]);
  });

  it("005 AC-1.1 the current trip's items come grouped in AC-3.3's order, in the order added", async () => {
    const list = await recurringList(adult, "Grouped", 5);
    const tripId = await currentTripOf(list);
    for (const [name, group] of [
      ["Soap", "cleaning"],
      ["Apples", "produce"],
      ["Milk", "dairy"],
      ["Bananas", "produce"],
    ] as const) {
      await as(adult, (tx) => addItem(tx, { tripId, name, group }));
    }
    const trip = await tripOf(adult, list);
    expect(trip.trip.id).toBe(tripId);
    expect(trip.itemCount).toBe(4);
    expect(trip.groups.map(({ group, items }) => [group, items.map((item) => item.name)])).toEqual([
      ["produce", ["Apples", "Bananas"]],
      ["dairy", ["Milk"]],
      ["cleaning", ["Soap"]],
    ]);
  });

  it("shows who added and checked an item, and who is going, keeping a former member marked", async () => {
    const list = await recurringList(adult, "Labels", 6);
    const tripId = await currentTripOf(list);
    const { item } = await as(leaver, (tx) => addItem(tx, { tripId, name: "Coffee" }));
    await as(partner, (tx) => setChecked(tx, item.id, true));
    await sql`
      update shopping.trips set going_by = ${partner.memberId}, going_since = now()
      where id = ${tripId}`.execute(fixtures.db);
    await sql`
      update identity.members set removed_at = now(), removed_reason = 'left'
      where id = ${leaver.memberId}`.execute(fixtures.db);

    const trip = await tripOf(adult, list);
    const coffee = trip.groups[0]!.items[0]!;
    expect(coffee.addedByLabel).toMatchObject({ name: "Leaver", former: true });
    expect(coffee.checkedByLabel).toMatchObject({ name: "Partner", former: false });
    expect(trip.shopper).toMatchObject({ id: partner.memberId, name: "Partner" });
    const summary = (await as(adult, (tx) => listLists(tx))).find((each) => each.id === list);
    expect(summary?.shopper).toMatchObject({ id: partner.memberId, name: "Partner" });

    // A member who left isn't shown as going anymore (spec, edge cases).
    await sql`
      update shopping.trips set going_by = ${leaver.memberId} where id = ${tripId}`.execute(
      fixtures.db,
    );
    expect((await tripOf(adult, list)).shopper).toBeNull();
  });

  it("another house's list, or an id that isn't one, is not found", async () => {
    for (const id of [otherList, randomUUID(), "not-an-id"]) {
      await expect(tripOf(adult, id)).rejects.toEqual(new ShoppingError("not-found"));
    }
    await expect(
      as(adult, async (tx) => addItem(tx, { tripId: await currentTripOf(otherList), name: "Tea" })),
    ).rejects.toEqual(new ShoppingError("not-found"));
  });
});

describe("suggestions (research R3)", () => {
  it("005 AC-1.2 suggestions rank by use and leave out items already on the list", async () => {
    const list = await recurringList(adult, "Suggestions", 7);
    const regular = randomUUID();
    await sql`
      insert into shopping.regular_items
        (id, house_id, list_id, name, group_key, default_quantity, is_not_must)
      values (${regular}, ${adult.houseId}, ${list}, 'Oat milk', 'dairy', '2', true)`.execute(
      fixtures.db,
    );
    await pastTrip(adult, list, [
      ["Milk", "dairy"],
      ["Oat milk", "dairy"],
    ]);
    await pastTrip(adult, list, [
      ["milk", "dairy"],
      ["Milky Way", "snacks"],
    ]);
    // Another list of the house counts too; another house doesn't.
    await pastTrip(adult, mainList, [["Milk", "dairy"]]);
    await pastTrip(other, otherList, [["Goat milk", "dairy"]]);
    await putOn(adult, await currentTripOf(list), [["Soy milk", "dairy"]]);

    const suggest = (text: string) => as(adult, (tx) => suggestItems(tx, list, text));
    expect(await suggest("  MIL ")).toEqual([
      // Three trips; spelled as it was last.
      {
        name: "Milk",
        group: "dairy",
        defaultQuantity: null,
        isNotMust: false,
        regularItemId: null,
      },
      // One trip each: the regular item first.
      {
        name: "Oat milk",
        group: "dairy",
        defaultQuantity: "2",
        isNotMust: true,
        regularItemId: regular,
      },
      {
        name: "Milky Way",
        group: "snacks",
        defaultQuantity: null,
        isNotMust: false,
        regularItemId: null,
      },
    ]);
    expect(await suggest("m")).toEqual([]);

    // One tap on a regular item adds it with its group, default quantity and mark.
    const tripId = await currentTripOf(list);
    const { item } = await as(adult, (tx) =>
      addItem(tx, { tripId, name: "Oat milk", regularItemId: regular }),
    );
    expect(item).toMatchObject({
      name: "Oat milk",
      group: "dairy",
      quantity: "2",
      isNotMust: true,
      regularItemId: regular,
    });
    expect((await suggest("milk")).map((each) => each.name)).toEqual(["Milk", "Milky Way"]);

    // "" means no quantity, not the default.
    await as(adult, (tx) => removeItem(tx, item.id));
    const bare = await as(adult, (tx) =>
      addItem(tx, { tripId, name: "Oat milk", regularItemId: regular, quantity: "" }),
    );
    expect(bare.item.quantity).toBeNull();
  });

  it("005 AC-1.2 at most 8 suggestions, and none for another house's list", async () => {
    const list = await recurringList(adult, "Many", 8);
    await pastTrip(
      adult,
      list,
      Array.from({ length: 10 }, (_, index) => [`Spice ${index}`, "pantry"] as [string, string]),
    );
    expect(await as(adult, (tx) => suggestItems(tx, list, "spice"))).toHaveLength(8);
    // Typing more than a name can hold still suggests.
    expect(
      await as(adult, (tx) => suggestItems(tx, list, `spice 1${" ".repeat(70)}`)),
    ).toHaveLength(1);

    const finished = randomUUID();
    await sql`
      insert into shopping.lists (id, house_id, kind, name, archived_at)
      values (${finished}, ${adult.houseId}, 'quick', 'Done', now())`.execute(fixtures.db);
    for (const id of [otherList, finished, "not-an-id"]) {
      await expect(as(adult, (tx) => suggestItems(tx, id, "milk"))).rejects.toEqual(
        new ShoppingError("not-found"),
      );
    }
  });
});

describe("adding and changing items", () => {
  it("005 AC-1.3 a typed name gets its last group or Other", async () => {
    const list = await recurringList(adult, "Groups", 9);
    await pastTrip(adult, list, [["Hummus", "pantry"]]);
    await pastTrip(adult, list, [["Hummus", "dairy"]]);
    const tripId = await currentTripOf(list);

    const hummus = await as(adult, (tx) => addItem(tx, { tripId, name: " HUMMUS " }));
    expect(hummus.item).toMatchObject({ name: "HUMMUS", group: "dairy" });
    const fresh = await as(adult, (tx) => addItem(tx, { tripId, name: "Za'atar  mix" }));
    expect(fresh.item).toMatchObject({ name: "Za'atar mix", group: "other" });
    const chosen = await as(adult, (tx) => addItem(tx, { tripId, name: "Pita", group: "bakery" }));
    expect(chosen.item.group).toBe("bakery");

    // The group can be changed on the item.
    const changed = await as(adult, (tx) =>
      updateItem(tx, { itemId: fresh.item.id, group: "pantry" }),
    );
    expect(changed.group).toBe("pantry");
    await expect(
      as(adult, (tx) => updateItem(tx, { itemId: fresh.item.id, group: "toys" })),
    ).rejects.toBeInstanceOf(ZodError);
  });

  it("005 AC-1.4 quantity and note are saved within their limits", async () => {
    const tripId = await currentTripOf(mainList);
    const { item } = await as(adult, (tx) =>
      addItem(tx, { tripId, name: "Tomatoes", quantity: " 1 kg ", note: "Ripe ones" }),
    );
    expect(item).toMatchObject({ quantity: "1 kg", note: "Ripe ones" });

    const longest = await as(adult, (tx) =>
      updateItem(tx, { itemId: item.id, quantity: "x".repeat(20), note: "n".repeat(100) }),
    );
    expect(longest).toMatchObject({ quantity: "x".repeat(20), note: "n".repeat(100) });
    // Only what's given changes; empty clears.
    const cleared = await as(adult, (tx) => updateItem(tx, { itemId: item.id, quantity: "" }));
    expect(cleared).toMatchObject({ quantity: null, note: "n".repeat(100) });
    expect(await as(adult, (tx) => updateItem(tx, { itemId: item.id }))).toEqual(cleared);

    for (const change of [{ quantity: "x".repeat(21) }, { note: "n".repeat(101) }]) {
      await expect(
        as(adult, (tx) => updateItem(tx, { itemId: item.id, ...change })),
      ).rejects.toBeInstanceOf(ZodError);
    }
    await expect(
      as(adult, (tx) => addItem(tx, { tripId, name: "x".repeat(61) })),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(as(adult, (tx) => addItem(tx, { tripId, name: "   " }))).rejects.toBeInstanceOf(
      ZodError,
    );
  });

  it("005 AC-1.5 removing a regular item from the list keeps it regular, and undo brings it back", async () => {
    const list = await recurringList(adult, "Remove", 10);
    const regular = randomUUID();
    await sql`
      insert into shopping.regular_items (id, house_id, list_id, name, group_key)
      values (${regular}, ${adult.houseId}, ${list}, 'Eggs', 'dairy')`.execute(fixtures.db);
    const tripId = await currentTripOf(list);
    const { item } = await as(adult, (tx) =>
      addItem(tx, { tripId, name: "Eggs", regularItemId: regular }),
    );

    await as(partner, (tx) => removeItem(tx, item.id));
    expect(await itemNames(adult, list)).toEqual([]);
    const { rows } = await sql<{ deleted_at: Date | null }>`
      select deleted_at from shopping.regular_items where id = ${regular}`.execute(fixtures.db);
    expect(rows).toEqual([{ deleted_at: null }]);

    const back = await as(partner, (tx) => restoreItem(tx, item.id));
    expect(back.id).toBe(item.id);
    expect(await itemNames(adult, list)).toEqual(["Eggs"]);
    // Removing or restoring twice: not found.
    await expect(as(adult, (tx) => restoreItem(tx, item.id))).rejects.toEqual(
      new ShoppingError("not-found"),
    );

    // Undo after someone added the same name meanwhile: that item stays.
    await as(adult, (tx) => removeItem(tx, item.id));
    await as(partner, (tx) => addItem(tx, { tripId, name: "eggs" }));
    await expect(as(adult, (tx) => restoreItem(tx, item.id))).rejects.toEqual(
      new ShoppingError("name-taken"),
    );
  });

  it("005 AC-1.8 adding a name already on the list returns the existing item", async () => {
    const list = await recurringList(adult, "Twice", 11);
    const tripId = await currentTripOf(list);
    const first = await as(adult, (tx) => addItem(tx, { tripId, name: "Bread", quantity: "1" }));
    const again = await as(partner, (tx) =>
      addItem(tx, { tripId, name: " bread ", quantity: "3" }),
    );
    expect(again).toEqual({ existing: true, item: first.item });

    // Two adults adding the same new name at the same moment: one item.
    const both = await Promise.all([
      as(adult, (tx) => addItem(tx, { tripId, name: "Butter" })),
      as(partner, (tx) => addItem(tx, { tripId, name: "BUTTER" })),
    ]);
    expect(both.map((each) => each.existing).sort()).toEqual([false, true]);
    expect(both[0].item.id).toBe(both[1].item.id);
    expect(await itemNames(adult, list)).toEqual(["Bread", "Butter"]);
  });

  it("005 AC-2.2 checking records who and when, unchecking clears both", async () => {
    const list = await recurringList(adult, "Checks", 12);
    const tripId = await currentTripOf(list);
    const { item } = await as(adult, (tx) => addItem(tx, { tripId, name: "Rice" }));

    const checked = await as(partner, (tx) => setChecked(tx, item.id, true));
    expect(checked.checkedBy).toBe(partner.memberId);
    expect(checked.checkedAt).toBeInstanceOf(Date);
    // When two adults check it, the later check wins (spec, edge cases).
    const again = await as(adult, (tx) => setChecked(tx, item.id, true));
    expect(again.checkedBy).toBe(adult.memberId);

    const unchecked = await as(adult, (tx) => setChecked(tx, item.id, false));
    expect(unchecked).toMatchObject({ checkedAt: null, checkedBy: null });
    await expect(as(adult, (tx) => setChecked(tx, item.id, "yes"))).rejects.toBeInstanceOf(
      ZodError,
    );
  });

  it("a finished trip refuses every change", async () => {
    const list = await recurringList(adult, "Finished", 13);
    const tripId = await currentTripOf(list);
    const { item } = await as(adult, (tx) => addItem(tx, { tripId, name: "Oil" }));
    const { item: removed } = await as(adult, (tx) => addItem(tx, { tripId, name: "Salt" }));
    await as(adult, (tx) => removeItem(tx, removed.id));
    await finishDirectly(adult, list);

    const notCurrent = new ShoppingError("not-current");
    await expect(as(adult, (tx) => addItem(tx, { tripId, name: "Flour" }))).rejects.toEqual(
      notCurrent,
    );
    await expect(
      as(adult, (tx) => updateItem(tx, { itemId: item.id, quantity: "2" })),
    ).rejects.toEqual(notCurrent);
    await expect(as(adult, (tx) => removeItem(tx, item.id))).rejects.toEqual(notCurrent);
    await expect(as(adult, (tx) => restoreItem(tx, removed.id))).rejects.toEqual(notCurrent);
    await expect(as(adult, (tx) => setChecked(tx, item.id, true))).rejects.toEqual(notCurrent);
  });

  it("another house's items can't be changed", async () => {
    const tripId = await currentTripOf(otherList);
    const { item } = await as(other, (tx) => addItem(tx, { tripId, name: "Honey" }));
    const notFound = new ShoppingError("not-found");
    await expect(
      as(adult, (tx) => updateItem(tx, { itemId: item.id, note: "mine" })),
    ).rejects.toEqual(notFound);
    await expect(as(adult, (tx) => removeItem(tx, item.id))).rejects.toEqual(notFound);
    await expect(as(adult, (tx) => setChecked(tx, item.id, true))).rejects.toEqual(notFound);
  });
});

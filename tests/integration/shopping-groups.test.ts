import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  addItem,
  removeItem,
  suggestItems,
  updateItem,
  type GroupKey,
  type TripItem,
} from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 014, T001: a group given to an item is remembered for its name in the
// house (AC-2.4, AC-2.5; research R4).

const fixtures = new Fixtures();
let adult: TestMember;
let other: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

type List = { id: string; tripId: string };

/** A new recurring list with its current trip, written directly. */
async function recurringList(member: TestMember, name: string): Promise<List> {
  const id = randomUUID();
  await sql`
    insert into shopping.lists (id, house_id, kind, name)
    values (${id}, ${member.houseId}, 'recurring', ${name})`.execute(fixtures.db);
  return { id, tripId: await newTrip(member, id) };
}

async function newTrip(member: TestMember, listId: string): Promise<string> {
  const id = randomUUID();
  await sql`
    insert into shopping.trips (id, house_id, list_id)
    values (${id}, ${member.houseId}, ${listId})`.execute(fixtures.db);
  return id;
}

/** Finishes the list's trip directly and starts an empty one. */
async function finish(member: TestMember, list: List): Promise<List> {
  await sql`
    update shopping.trips
    set finished_at = now(), finished_by = ${member.memberId}, store_id = ${randomUUID()},
      must_amount = 0, not_must_amount = 0
    where id = ${list.tripId}`.execute(fixtures.db);
  return { id: list.id, tripId: await newTrip(member, list.id) };
}

async function regularItem(member: TestMember, listId: string, name: string, group: GroupKey) {
  const id = randomUUID();
  await sql`
    insert into shopping.regular_items (id, house_id, list_id, name, group_key)
    values (${id}, ${member.houseId}, ${listId}, ${name}, ${group})`.execute(fixtures.db);
  return id;
}

async function regularGroup(id: string): Promise<string> {
  const { rows } = await sql<{ group_key: string }>`
    select group_key from shopping.regular_items where id = ${id}`.execute(fixtures.db);
  return rows[0]!.group_key;
}

const add = async (
  member: TestMember,
  list: List,
  name: string,
  more: { group?: GroupKey; regularItemId?: string } = {},
): Promise<TripItem> =>
  (await as(member, (tx) => addItem(tx, { tripId: list.tripId, name, ...more }))).item;
const remove = (member: TestMember, item: TripItem) => as(member, (tx) => removeItem(tx, item.id));
const giveGroup = (member: TestMember, item: TripItem, group: GroupKey) =>
  as(member, (tx) => updateItem(tx, { itemId: item.id, group }));

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Shopping groups house");
  other = await fixtures.moneyHouse("Other groups house");
});
afterAll(() => fixtures.cleanUp());

describe("a group is remembered (spec 014, User Story 2)", () => {
  it("014 AC-2.4 a group is remembered after the item is removed, after its trip ends, and after an add under Other", async () => {
    const list = await recurringList(adult, "Remembered");
    const cookies = await add(adult, list, "Tahini cookies");
    expect(cookies.group).toBe("other");
    await giveGroup(adult, cookies, "snacks");

    // Removed: still remembered, whatever the case and spaces.
    await remove(adult, cookies);
    const again = await add(adult, list, "  tahini   COOKIES ");
    expect(again.group).toBe("snacks");

    // The trip ended.
    const next = await finish(adult, list);
    const afterTrip = await add(adult, next, "Tahini cookies");
    expect(afterTrip.group).toBe("snacks");

    // Once more under Other, newest of all: the group somebody gave still wins.
    await remove(adult, afterTrip);
    await remove(adult, await add(adult, next, "Tahini cookies", { group: "other" }));
    expect((await add(adult, next, "Tahini cookies")).group).toBe("snacks");

    // On another list of the house too.
    const elsewhere = await recurringList(adult, "Elsewhere");
    expect((await add(adult, elsewhere, "Tahini cookies")).group).toBe("snacks");
  });

  it("014 AC-2.4 the newest group wins, and the list's regular item before it", async () => {
    const list = await recurringList(adult, "Newest");
    await remove(adult, await add(adult, list, "Hummus", { group: "pantry" }));
    await remove(adult, await add(adult, list, "Hummus", { group: "dairy" }));
    const newest = await add(adult, list, "Hummus");
    expect(newest.group).toBe("dairy");
    await remove(adult, newest);

    await regularItem(adult, list.id, "Hummus", "frozen");
    expect((await add(adult, list, "hummus")).group).toBe("frozen");
    // A regular item is one list's: another list goes by the house's items.
    const elsewhere = await recurringList(adult, "Newest elsewhere");
    await remove(adult, await add(adult, elsewhere, "Hummus", { group: "baby" }));
    expect((await add(adult, elsewhere, "Hummus")).group).toBe("baby");
  });

  it("014 AC-2.4 a suggestion has the group that adding it gives", async () => {
    let list = await recurringList(adult, "Suggested");
    const soap = await add(adult, list, "Olive soap", { group: "personal_care" });
    const regular = await regularItem(adult, list.id, "Olive brush", "other");
    await remove(adult, await add(adult, list, "Olive brush", { group: "cleaning" }));
    // Removed only: never suggested, though its group is remembered.
    await remove(adult, await add(adult, list, "Olive jam", { group: "pantry" }));
    list = await finish(adult, list);
    // The newest one is under Other.
    const elsewhere = await recurringList(adult, "Suggested elsewhere");
    await add(adult, elsewhere, soap.name, { group: "other" });

    const suggested = await as(adult, (tx) => suggestItems(tx, list.id, "olive"));
    expect(suggested.map(({ name, group }) => [name, group])).toEqual([
      ["Olive soap", "personal_care"],
      ["Olive brush", "cleaning"],
    ]);
    const tapped = await add(adult, list, "Olive brush", { regularItemId: regular });
    expect(tapped).toMatchObject({ group: "cleaning", regularItemId: regular });
  });

  it("014 AC-2.4 another house's items never decide a group", async () => {
    const theirs = await recurringList(other, "Theirs");
    await regularItem(other, theirs.id, "Halva", "snacks");
    await add(other, theirs, "Halva", { group: "snacks" });
    const ours = await recurringList(adult, "Ours");
    expect((await add(adult, ours, "Halva")).group).toBe("other");
  });

  it("014 AC-2.5 a regular item under Other gets the group given on the list, and one with a group keeps its own", async () => {
    const list = await recurringList(adult, "Regulars");
    const elsewhere = await recurringList(adult, "Regulars elsewhere");
    const batteries = await regularItem(adult, list.id, "Batteries", "other");
    const sameNameElsewhere = await regularItem(adult, elsewhere.id, "Batteries", "other");
    const theirs = await regularItem(
      other,
      (await recurringList(other, "Their regulars")).id,
      "Batteries",
      "other",
    );
    const rice = await regularItem(adult, list.id, "Rice", "pantry");

    const item = await add(adult, list, "Batteries", { regularItemId: batteries });
    // Another change, or "Other" itself, changes nothing there.
    await as(adult, (tx) => updateItem(tx, { itemId: item.id, quantity: "4" }));
    await giveGroup(adult, item, "other");
    expect(await regularGroup(batteries)).toBe("other");

    await giveGroup(adult, item, "cleaning");
    expect(await regularGroup(batteries)).toBe("cleaning");
    // Only this list's, and only this house's.
    expect(await regularGroup(sameNameElsewhere)).toBe("other");
    expect(await regularGroup(theirs)).toBe("other");
    const { rows } = await sql<{ actor_member_id: string }>`
      select actor_member_id from platform.audit_log
      where table_name = 'shopping.regular_items' and row_id = ${batteries}
        and action = 'update' and after ->> 'group_key' = 'cleaning'`.execute(fixtures.db);
    expect(rows).toEqual([{ actor_member_id: adult.memberId }]);

    // It has a group now, so only the list's settings change it.
    await giveGroup(adult, item, "personal_care");
    expect(await regularGroup(batteries)).toBe("cleaning");
    const riceItem = await add(adult, list, "Rice", { regularItemId: rice });
    await giveGroup(adult, riceItem, "frozen");
    expect(await regularGroup(rice)).toBe("pantry");
  });
});

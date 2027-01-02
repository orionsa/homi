import { randomUUID } from "node:crypto";

import { sql, type KyselyPlugin } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  addItem,
  addItems,
  getCurrentTrip,
  removeItem,
  setChecked,
  ShoppingError,
  updateItem,
  type GroupKey,
  type TripItem,
} from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 014, T002: a whole list added at once (contracts/shopping.md; research R2, R3).

const fixtures = new Fixtures();
let adult: TestMember;
let partner: TestMember;
let other: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

type List = { id: string; tripId: string };

/** A new recurring list with its current trip, written directly. */
async function recurringList(member: TestMember, name: string): Promise<List> {
  const list = { id: randomUUID(), tripId: randomUUID() };
  await sql`
    insert into shopping.lists (id, house_id, kind, name)
    values (${list.id}, ${member.houseId}, 'recurring', ${name})`.execute(fixtures.db);
  await sql`
    insert into shopping.trips (id, house_id, list_id)
    values (${list.tripId}, ${member.houseId}, ${list.id})`.execute(fixtures.db);
  return list;
}

async function regularItem(
  member: TestMember,
  list: List,
  item: { name: string; group: GroupKey; quantity?: string; notMust?: boolean },
): Promise<string> {
  const id = randomUUID();
  await sql`
    insert into shopping.regular_items
      (id, house_id, list_id, name, group_key, default_quantity, is_not_must)
    values (${id}, ${member.houseId}, ${list.id}, ${item.name}, ${item.group},
      ${item.quantity ?? null}, ${item.notMust ?? false})`.execute(fixtures.db);
  return id;
}

const addMany = (member: TestMember, list: List, text: string) =>
  as(member, (tx) => addItems(tx, { tripId: list.tripId, lines: text.split("\n") }));
const addOne = async (member: TestMember, list: List, name: string, more: object = {}) =>
  (await as(member, (tx) => addItem(tx, { tripId: list.tripId, name, ...more }))).item;

const onList = async (member: TestMember, list: List) =>
  (await as(member, (tx) => getCurrentTrip(tx, list.id))).groups.flatMap((group) => group.items);
/** Name → quantity, as the list shows them. */
const quantities = async (member: TestMember, list: List) =>
  Object.fromEntries((await onList(member, list)).map((item) => [item.name, item.quantity]));
const names = (items: TripItem[]) => items.map((item) => item.name).sort();

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Add many house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
  other = await fixtures.moneyHouse("Other add many house");
});
afterAll(() => fixtures.cleanUp());

describe("adding a whole list (spec 014, User Story 1)", () => {
  it("014 AC-1.3 every line becomes an item, with its quantity", async () => {
    const list = await recurringList(adult, "Whole list");
    const text = "milk\neggs\n\ntomato\ntoilet paper\n2 pita bread\nlettuce 2\n";
    const result = await addMany(adult, list, text);
    expect(result.added).toHaveLength(6);
    expect(result.updated).toEqual([]);
    expect(result.unchanged).toEqual([]);
    expect(result.added.every((item) => item.createdBy === adult.memberId)).toBe(true);
    expect(await quantities(partner, list)).toEqual({
      milk: null,
      eggs: null,
      tomato: null,
      "toilet paper": null,
      "pita bread": "2",
      lettuce: "2",
    });
    // Added at one moment, so they show by name.
    expect((await onList(adult, list)).map((item) => item.name)).toEqual([
      "eggs",
      "lettuce",
      "milk",
      "pita bread",
      "toilet paper",
      "tomato",
    ]);
  });

  it("014 AC-1.5 a known name keeps its number, unless the rest is known too", async () => {
    const list = await recurringList(adult, "Numbers in names");
    const elsewhere = await recurringList(adult, "Numbers elsewhere");
    await addMany(adult, elsewhere, "7 up 2");
    expect(await quantities(adult, elsewhere)).toEqual({ "7 up": "2" });
    await addMany(adult, list, "7 UP");
    expect(await quantities(adult, list)).toEqual({ "7 UP": null });

    // Saved as a name by the old field.
    await addOne(adult, elsewhere, "2 oat bars");
    await addMany(adult, list, "2 oat bars");
    expect(await quantities(adult, list)).toEqual({ "7 UP": null, "2 oat bars": null });
    // Once "oat bars" is a name too, the number is the quantity.
    await addMany(adult, elsewhere, "oat bars");
    await addMany(adult, list, "2 oat bars");
    expect(await quantities(adult, list)).toMatchObject({ "oat bars": "2" });

    // A regular item's name counts; a removed item's doesn't.
    await regularItem(adult, list, { name: "9 grain", group: "bakery" });
    await as(adult, async (tx) =>
      removeItem(tx, (await addItem(tx, { tripId: list.tripId, name: "5 seeds" })).item.id),
    );
    await addMany(adult, list, "9 grain\n5 seeds");
    expect(await quantities(adult, list)).toMatchObject({ "9 grain": null, seeds: "5" });
  });

  it("the same number of queries for 2 lines and for 100", async () => {
    let queries = 0;
    const counter: KyselyPlugin = {
      transformQuery: ({ node }) => {
        queries++;
        return node;
      },
      transformResult: async ({ result }) => result,
    };
    const countFor = async (lines: string[]) => {
      const list = await recurringList(adult, `Counted ${lines.length}`);
      // Half are there already, so quantities change too.
      const half = lines.slice(0, lines.length / 2);
      await as(adult, (tx) => addItems(tx, { tripId: list.tripId, lines: half }));
      queries = 0;
      const result = await withUserTransaction(
        adult.user,
        (tx) => addItems(tx, { tripId: list.tripId, lines: lines.map((line) => `${line} 3`) }),
        fixtures.db.withPlugin(counter),
      );
      expect(result.added).toHaveLength(lines.length / 2);
      expect(result.updated).toHaveLength(lines.length / 2);
      return queries;
    };
    const few = await countFor(["thing a", "thing b"]);
    expect(few).toBeGreaterThan(0);
    const many = Array.from({ length: 100 }, (_, index) => `thing ${index}x`);
    expect(await countFor(many)).toBe(few);
  });
});

describe("groups of a whole list (spec 014, User Story 2)", () => {
  it("014 AC-2.1 a regular item's name brings its group, not-must mark and default quantity", async () => {
    const list = await recurringList(adult, "Regulars");
    const bamba = await regularItem(adult, list, {
      name: "Bamba",
      group: "snacks",
      quantity: "3",
      notMust: true,
    });
    await regularItem(adult, list, { name: "Rice", group: "pantry", quantity: "1 kg" });
    const { added } = await addMany(adult, list, "bamba\nrice 2");
    expect(added.find((item) => item.name === "Bamba")).toMatchObject({
      group: "snacks",
      quantity: "3",
      isNotMust: true,
      regularItemId: bamba,
    });
    // The line's quantity wins over the default.
    expect(added.find((item) => item.name === "Rice")).toMatchObject({
      group: "pantry",
      quantity: "2",
      isNotMust: false,
    });
  });

  it("014 AC-2.2 a past name gets its last group, and 014 AC-2.3 a new name goes under Other", async () => {
    const past = await recurringList(adult, "Past");
    await addOne(adult, past, "Granola", { group: "pantry" });
    await as(adult, async (tx) => {
      const { item } = await addItem(tx, { tripId: past.tripId, name: "Halva" });
      await updateItem(tx, { itemId: item.id, group: "snacks" });
      await removeItem(tx, item.id);
    });
    const list = await recurringList(adult, "Groups");
    const { added } = await addMany(adult, list, "  GRANOLA \n2 halva\nbrand new thing");
    expect(Object.fromEntries(added.map((item) => [item.name, item.group]))).toEqual({
      GRANOLA: "pantry",
      halva: "snacks",
      "brand new thing": "other",
    });
  });
});

describe("repeats and refusals (spec 014, User Story 3)", () => {
  it("014 AC-3.1 a quantity updates the item already there and leaves its check", async () => {
    const list = await recurringList(adult, "Update");
    const lettuce = await addOne(adult, list, "Lettuce", { group: "produce", note: "Crisp" });
    const checked = await as(partner, (tx) => setChecked(tx, lettuce.id, true));
    const result = await addMany(adult, list, "LETTUCE 4\nrice");
    expect(names(result.added)).toEqual(["rice"]);
    expect(result.updated).toEqual([{ ...checked, quantity: "4", previousQuantity: null }]);
    expect((await onList(adult, list)).find((item) => item.id === lettuce.id)).toMatchObject({
      name: "Lettuce",
      quantity: "4",
      note: "Crisp",
      group: "produce",
      checkedBy: partner.memberId,
    });
  });

  it("014 AC-3.2 no quantity leaves it unchanged", async () => {
    const list = await recurringList(adult, "Unchanged");
    // Also for a regular item: its default isn't put back.
    await regularItem(adult, list, { name: "Milk", group: "dairy", quantity: "1" });
    const milk = await addOne(adult, list, "Milk", { quantity: "3" });
    const result = await addMany(adult, list, "milk");
    expect(result).toEqual({ added: [], updated: [], unchanged: [milk] });
    // The same quantity again changes nothing either.
    expect((await addMany(adult, list, "milk 3")).unchanged).toEqual([milk]);
    expect(await quantities(adult, list)).toEqual({ Milk: "3" });
  });

  it("014 AC-3.3 a name on two lines is one item with the last quantity", async () => {
    const list = await recurringList(adult, "Twice");
    const text = "bread\nBread 3\nsoap 2\nsoap\ncorn 1\n5 corn";
    expect(names((await addMany(adult, list, text)).added)).toEqual(["bread", "corn", "soap"]);
    expect(await quantities(adult, list)).toEqual({ bread: "3", soap: "2", corn: "5" });
  });

  it("014 AC-3.4 a long line or a 101st item adds nothing", async () => {
    const list = await recurringList(adult, "Limits");
    const long = "x".repeat(61);
    await expect(addMany(adult, list, `milk\n2 ${long}\neggs`)).rejects.toEqual(
      new ShoppingError("line-too-long", `2 ${long}`),
    );
    const lines = Array.from({ length: 101 }, (_, index) => `thing ${index}x`);
    await expect(addMany(adult, list, lines.join("\n"))).rejects.toEqual(
      new ShoppingError("too-many-lines"),
    );
    await expect(addMany(adult, list, " \n ")).rejects.toEqual(new ShoppingError("invalid"));
    await expect(
      as(adult, (tx) => addItems(tx, { tripId: list.tripId, lines: "milk" })),
    ).rejects.toBeInstanceOf(ZodError);
    expect(await onList(adult, list)).toEqual([]);

    // The longest that fits: the quantity isn't part of the name, nor are empty lines.
    await addMany(adult, list, `${"y".repeat(60)} 999\n\n${lines.slice(0, 99).join("\n\n")}`);
    expect(await onList(adult, list)).toHaveLength(100);
  });

  it("014 AC-3.5 a failure part-way adds nothing", async () => {
    const list = await recurringList(adult, "Part-way");
    await addOne(adult, list, "Milk", { quantity: "1" });
    await expect(
      as(adult, async (tx) => {
        await addItems(tx, { tripId: list.tripId, lines: ["milk 5", "eggs"] });
        throw new Error("The connection dropped");
      }),
    ).rejects.toThrow("The connection dropped");
    expect(await quantities(adult, list)).toEqual({ Milk: "1" });
  });

  it("two adults adding overlapping lists at once: one item per name, and both succeed", async () => {
    const list = await recurringList(adult, "At once");
    const all = Array.from({ length: 30 }, (_, index) => `thing ${index}x`);
    const results = await Promise.all([
      addMany(adult, list, all.join("\n")),
      addMany(partner, list, [...all].reverse().join("\n")),
      addMany(partner, list, all.slice(10, 20).join(" 2\n")),
    ]);
    expect(results.flatMap((result) => result.added)).toHaveLength(30);
    expect(await onList(adult, list)).toHaveLength(30);
  });

  it("a finished trip is not-current, another house's trip not-found", async () => {
    const list = await recurringList(adult, "Finished");
    await expect(addMany(other, list, "milk")).rejects.toEqual(new ShoppingError("not-found"));
    await sql`
      update shopping.trips
      set finished_at = now(), finished_by = ${adult.memberId}, store_id = ${randomUUID()},
        must_amount = 0, not_must_amount = 0
      where id = ${list.tripId}`.execute(fixtures.db);
    await expect(addMany(adult, list, "milk")).rejects.toEqual(new ShoppingError("not-current"));
    // Another house's names don't count as known here.
    await addOne(other, await recurringList(other, "Theirs"), "8 secrets");
    const ours = await recurringList(adult, "Ours");
    await addMany(adult, ours, "8 secrets");
    expect(await quantities(adult, ours)).toEqual({ secrets: "8" });
  });
});

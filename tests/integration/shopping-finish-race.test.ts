import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { createStore } from "@/modules/finance";
import { addItem, setChecked, ShoppingError } from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { finishAsShopper } from "./finish-as-shopper";

// Spec 005, T011 (AC-2.9, SC-003): finishing at the same moment as another
// finish, an add or a check. The trip's row lock (research R4) and the
// database's guard on a finished trip's items (migration 0015) keep them apart.

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let adult: MoneyMember;
let partner: TestMember;
let store: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

/** A recurring list with a current trip holding one checked item and one unchecked. */
async function tripWithItems(name: string) {
  const listId = randomUUID();
  await sql`
    insert into shopping.lists (id, house_id, kind, name, category_id)
    values (${listId}, ${adult.houseId}, 'recurring', ${name},
      ${adult.categories.supermarket!})`.execute(fixtures.db);
  const { rows } = await sql<{ id: string }>`
    insert into shopping.trips (house_id, list_id) values (${adult.houseId}, ${listId})
    returning id`.execute(fixtures.db);
  const tripId = rows[0]!.id;
  const { item: checked } = await as(adult, (tx) => addItem(tx, { tripId, name: "Milk" }));
  await as(adult, (tx) => setChecked(tx, checked.id, true));
  const { item: unchecked } = await as(adult, (tx) => addItem(tx, { tripId, name: "Bread" }));
  return { listId, tripId, uncheckedId: unchecked.id };
}

const finishInput = (tripId: string) => ({
  tripId,
  storeId: store,
  mustAmount: "100",
  notMustAmount: "20",
  carryOverItemIds: [],
});

async function count(query: ReturnType<typeof sql<{ n: string }>>): Promise<number> {
  const { rows } = await query.execute(fixtures.db);
  return Number(rows[0]!.n);
}

/** Finishes the trip, holding the transaction open a moment before it commits. */
const slowFinish = (tripId: string) =>
  as(adult, async (tx) => {
    const finished = await finishAsShopper(tx, finishInput(tripId));
    await wait(400);
    return finished;
  });

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Racing house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
  store = await as(adult, (tx) => createStore(tx, "Shufersal"));
});

afterAll(() => fixtures.cleanUp());

describe("finishing at the same moment (research R4)", () => {
  it("005 AC-2.9 two finishes at the same moment create one set of expenses", async () => {
    for (let round = 0; round < 3; round++) {
      const { listId, tripId } = await tripWithItems(`Race ${round}`);
      const results = await Promise.allSettled([
        as(adult, (tx) => finishAsShopper(tx, finishInput(tripId))),
        as(partner, (tx) => finishAsShopper(tx, finishInput(tripId))),
      ]);
      const done = results.filter((result) => result.status === "fulfilled");
      const refused = results.filter((result) => result.status === "rejected");
      expect(done).toHaveLength(1);
      expect(refused.map((result) => result.reason)).toEqual([
        new ShoppingError("already-finished"),
      ]);
      expect(
        await count(sql<{ n: string }>`
          select count(*) as n from finance.expenses where source_id = ${tripId}`),
      ).toBe(2);
      // One next list, not two.
      expect(
        await count(sql<{ n: string }>`
          select count(*) as n from shopping.trips where list_id = ${listId}`),
      ).toBe(2);
    }
  });

  it("005 AC-2.9 a finish holds the trip locked until it commits", async () => {
    // The trigger keep_finished_trip guards the outcome too; this shows the
    // lock itself (research R4): nothing else can take the trip meanwhile.
    const { tripId } = await tripWithItems("Lock");
    const finishing = slowFinish(tripId);
    await wait(150);
    await expect(
      fixtures.db
        .transaction()
        .execute((tx) =>
          sql`select id from shopping.trips where id = ${tripId} for update nowait`.execute(tx),
        ),
    ).rejects.toMatchObject({ code: "55P03" });
    await expect(finishing).resolves.toBeDefined();
  });

  it("an add at the same moment as a finish is refused as not current", async () => {
    const { tripId } = await tripWithItems("Add race");
    const finishing = slowFinish(tripId);
    await wait(150);
    const adding = as(partner, (tx) => addItem(tx, { tripId, name: "Late item" }));
    await expect(finishing).resolves.toBeDefined();
    await expect(adding).rejects.toEqual(new ShoppingError("not-current"));
    expect(
      await count(sql<{ n: string }>`
        select count(*) as n from shopping.trip_items where trip_id = ${tripId}`),
    ).toBe(2);
  });

  it("a check at the same moment as a finish is refused as not current", async () => {
    const { tripId, uncheckedId } = await tripWithItems("Check race");
    const finishing = slowFinish(tripId);
    await wait(150);
    const checking = as(partner, (tx) => setChecked(tx, uncheckedId, true));
    await expect(finishing).resolves.toBeDefined();
    await expect(checking).rejects.toEqual(new ShoppingError("not-current"));
    expect(
      await count(sql<{ n: string }>`
        select count(*) as n from shopping.trip_items
        where id = ${uncheckedId} and checked_at is not null`),
    ).toBe(0);
  });
});

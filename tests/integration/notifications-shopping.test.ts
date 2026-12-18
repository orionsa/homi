import { randomBytes, randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { FakePushService } from "@/lib/push/fake";
import { createStore } from "@/modules/finance";
import { registerDevice, sendDue } from "@/modules/notifications";
import {
  addItem,
  getCurrentTrip,
  getTripState,
  listLists,
  setChecked,
  setGoing,
  setUpHouseShopping,
} from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { finishAsShopper } from "./finish-as-shopper";

// Spec 008, T010: "I'm going shopping" tells the other adults (AC-3.5), and
// is taken back when it no longer applies (AC-5.6; research R5).

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let anna: MoneyMember;
let ben: TestMember;
let dana: TestMember;
let mainListId: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const tripOf = async (listId: string) =>
  (await as(anna, (tx) => getCurrentTrip(tx, listId))).trip.id;

type Row = {
  id: string;
  member_id: string;
  actor_member_id: string | null;
  subject_id: string | null;
  params: Record<string, unknown>;
  link: string;
  actions: string[];
  withdrawn_at: Date | null;
};

async function goingRows(tripId: string): Promise<Row[]> {
  const { rows } = await sql<Row>`
    select id, member_id, actor_member_id, subject_id, params, link, actions, withdrawn_at
    from notifications.queue
    where type = 'going_shopping' and subject_id = ${tripId}
    order by member_id`.execute(fixtures.db);
  return rows;
}

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.moneyHouse("Shopping notices house");
  ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Ben");
  dana = await fixtures.memberWithLogin(anna.houseId, "adult", "Dana");
  await fixtures.kidIn(anna.houseId, "Noam");
  await as(anna, (tx) => setUpHouseShopping(tx));
  mainListId = (await as(anna, (tx) => listLists(tx))).find((list) => list.isMain)!.id;
});

afterAll(() => fixtures.cleanUp());

describe("going shopping", () => {
  it("008 AC-3.5 going shopping notifies the other adults with open list", async () => {
    const tripId = await tripOf(mainListId);
    await as(anna, (tx) => setGoing(tx, tripId, true));
    const rows = await goingRows(tripId);
    // Ben and Dana; not Anna herself (AC-3.7), not the kid.
    expect(rows.map((row) => row.member_id).sort()).toEqual([ben.memberId, dana.memberId].sort());
    for (const row of rows) {
      expect(row).toMatchObject({
        actor_member_id: anna.memberId,
        link: `/shopping/lists/${mainListId}`,
        actions: ["open_list"],
        params: { list: null, main: true },
      });
    }
    expect(await as(ben, (tx) => getTripState(tx, tripId))).toMatchObject({
      goingBy: anna.memberId,
      finished: false,
      listId: mainListId,
    });

    // Not going after all: taken back, still in their lists.
    await as(anna, (tx) => setGoing(tx, tripId, false));
    expect((await goingRows(tripId)).every((row) => row.withdrawn_at !== null)).toBe(true);
  });

  it("008 AC-5.6 not going after all and a finished trip are not pushed after quiet hours", async () => {
    // Ben's phone, and quiet hours that last all day.
    await as(ben, (tx) =>
      registerDevice(tx, {
        endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
        keys: {
          p256dh: `B${randomBytes(64).toString("base64url")}`,
          auth: randomBytes(16).toString("base64url"),
        },
        userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/131.0 Mobile Safari/537.36",
      }),
    );
    await as(ben, (tx) =>
      sql`insert into notifications.quiet_hours (house_id, member_id, start_time, end_time)
        values (${ben.houseId}, ${ben.memberId}, '00:00', '23:59')`.execute(tx),
    );
    const tripId = await tripOf(mainListId);
    // Dana goes and finishes the trip while Ben's quiet hours last.
    const { item } = await as(dana, (tx) => addItem(tx, { tripId, name: "Milk" }));
    await as(dana, (tx) => setChecked(tx, item.id, true));
    const store = await as(dana, (tx) => createStore(tx, "Corner shop"));
    await as(dana, (tx) =>
      finishAsShopper(tx, {
        tripId,
        storeId: store,
        mustAmount: "10",
        notMustAmount: "0",
        carryOverItemIds: [],
      }),
    );
    // (The trip is the one Anna went to and didn't, above: only Dana's going counts here.)
    const bens = (await goingRows(tripId)).filter(
      (row) => row.member_id === ben.memberId && row.actor_member_id === dana.memberId,
    );
    expect(bens).toHaveLength(1);
    expect(bens[0]!.withdrawn_at).not.toBeNull();
    // The quiet hours end: nothing about the trip is pushed.
    await sql`update notifications.queue set deliver_after = now() - interval '1 minute'
      where id = ${bens[0]!.id}`.execute(fixtures.db);
    const fake = new FakePushService();
    await sendDue(fixtures.db, { memberId: ben.memberId, push: fake.push });
    expect(fake.pushes.map((each) => each.payload.id)).not.toContain(bens[0]!.id);
    expect(await as(ben, (tx) => getTripState(tx, tripId))).toMatchObject({
      finished: true,
      goingBy: null,
    });
  });
});

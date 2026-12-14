import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { withUserTransaction } from "@/lib/db/transaction";
import { createStore } from "@/modules/finance";
import { removeMember } from "@/modules/identity";
import {
  addItem,
  createList,
  deleteList,
  getCurrentTrip,
  goingShopping,
  listLists,
  setChecked,
  setGoing,
  setUpHouseShopping,
} from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { finishAsShopper } from "./finish-as-shopper";

// Spec 005, T018: "I'm going shopping" (AC-6.1, AC-6.2; research R8).

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let adult: MoneyMember;
let partner: TestMember;
let other: MoneyMember;
let mainListId: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const refusal = (code: string) => expect.objectContaining({ name: "ShoppingError", code });
const tripOf = async (listId: string) =>
  (await as(adult, (tx) => getCurrentTrip(tx, listId))).trip.id;

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Going house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
  other = await fixtures.moneyHouse("Other going house");
  await as(adult, (tx) => setUpHouseShopping(tx));
  await as(other, (tx) => setUpHouseShopping(tx));
  mainListId = (await as(adult, (tx) => listLists(tx))).find((list) => list.isMain)!.id;
});

afterAll(() => fixtures.cleanUp());

describe("going shopping (R8)", () => {
  it("005 AC-6.1 others see who is going shopping, live, until finished or cancelled", async () => {
    const tripId = await tripOf(mainListId);
    await as(partner, (tx) => setGoing(tx, tripId, true));
    // The others see it on the list, on Shopping and on the home screen.
    const list = await as(adult, (tx) => getCurrentTrip(tx, mainListId));
    expect(list.shopper).toMatchObject({ id: partner.memberId, name: "Partner" });
    const main = (await as(adult, (tx) => listLists(tx))).find((each) => each.isMain)!;
    expect(main.shopper).toMatchObject({ id: partner.memberId });
    expect(await as(adult, (tx) => goingShopping(tx))).toEqual([
      expect.objectContaining({
        listId: mainListId,
        isMe: false,
        shopper: expect.objectContaining({ id: partner.memberId }),
      }),
    ]);
    // Another house sees nothing.
    expect(await as(other, (tx) => goingShopping(tx))).toEqual([]);
    // Someone else's sign isn't taken over, even from a screen that still
    // offers "I'm going shopping".
    await expect(as(adult, (tx) => setGoing(tx, tripId, true))).rejects.toEqual(
      refusal("someone-going"),
    );
    expect((await as(adult, (tx) => getCurrentTrip(tx, mainListId))).shopper).toMatchObject({
      id: partner.memberId,
    });

    // "Not going after all" by someone else changes nothing; by the shopper, it clears.
    await as(adult, (tx) => setGoing(tx, tripId, false));
    expect((await as(adult, (tx) => goingShopping(tx))).length).toBe(1);
    await as(partner, (tx) => setGoing(tx, tripId, false));
    expect(await as(adult, (tx) => goingShopping(tx))).toEqual([]);

    // Finishing clears it.
    await as(partner, (tx) => setGoing(tx, tripId, true));
    const { item } = await as(adult, (tx) => addItem(tx, { tripId, name: "Milk" }));
    await as(adult, (tx) => setChecked(tx, item.id, true));
    const store = await as(adult, (tx) => createStore(tx, "Corner shop"));
    await as(partner, (tx) =>
      finishAsShopper(tx, {
        tripId,
        storeId: store,
        mustAmount: "10",
        notMustAmount: "0",
        carryOverItemIds: [],
      }),
    );
    expect(await as(adult, (tx) => goingShopping(tx))).toEqual([]);
    expect((await as(adult, (tx) => getCurrentTrip(tx, mainListId))).shopper).toBeNull();
    // A finished trip can't be gone to; another house's trip isn't found.
    await expect(as(partner, (tx) => setGoing(tx, tripId, true))).rejects.toEqual(
      refusal("not-current"),
    );
    await expect(as(other, (tx) => setGoing(tx, tripId, true))).rejects.toEqual(
      refusal("not-found"),
    );
    // "Not going after all" from a stale screen once it's finished.
    await expect(as(partner, (tx) => setGoing(tx, tripId, false))).rejects.toEqual(
      refusal("not-current"),
    );
  });

  it("refuses anything but true or false, and a deleted list's trip", async () => {
    const tripId = await tripOf(mainListId);
    await expect(as(adult, (tx) => setGoing(tx, tripId, "false"))).rejects.toBeInstanceOf(ZodError);
    await expect(as(adult, (tx) => setGoing(tx, tripId, 0))).rejects.toBeInstanceOf(ZodError);
    expect(await as(adult, (tx) => goingShopping(tx))).toEqual([]);

    const pharmacy = await as(adult, (tx) =>
      createList(tx, { name: "Going pharmacy", categoryId: adult.categories.health }),
    );
    const pharmacyTrip = await tripOf(pharmacy);
    await as(adult, (tx) => deleteList(tx, pharmacy));
    await expect(as(adult, (tx) => setGoing(tx, pharmacyTrip, true))).rejects.toEqual(
      refusal("not-found"),
    );
  });

  it("005 AC-6.2 the shopper never sees their own going as news", async () => {
    const tripId = await tripOf(mainListId);
    await as(adult, (tx) => setGoing(tx, tripId, true));
    expect(await as(adult, (tx) => goingShopping(tx))).toEqual([
      expect.objectContaining({ isMe: true }),
    ]);
    expect(await as(partner, (tx) => goingShopping(tx))).toEqual([
      expect.objectContaining({ isMe: false }),
    ]);
    await as(adult, (tx) => setGoing(tx, tripId, false));
  });

  it("a removed member's sign is gone", async () => {
    const leaving = await fixtures.memberWithLogin(adult.houseId, "adult", "Leaving");
    const tripId = await tripOf(mainListId);
    await as(leaving, (tx) => setGoing(tx, tripId, true));
    expect((await as(adult, (tx) => goingShopping(tx))).length).toBe(1);
    const admin = await fixtures.memberWithLogin(adult.houseId, "admin", "Admin");
    await as(admin, (tx) => removeMember(tx, leaving.memberId));
    expect(await as(adult, (tx) => goingShopping(tx))).toEqual([]);
    expect((await as(adult, (tx) => getCurrentTrip(tx, mainListId))).shopper).toBeNull();
    const main = (await as(adult, (tx) => listLists(tx))).find((each) => each.isMain)!;
    expect(main.shopper).toBeNull();
    // A former member's sign doesn't block anyone else from going.
    await as(adult, (tx) => setGoing(tx, tripId, true));
    expect(await as(adult, (tx) => goingShopping(tx))).toEqual([
      expect.objectContaining({ isMe: true }),
    ]);
    await as(adult, (tx) => setGoing(tx, tripId, false));
  });
});

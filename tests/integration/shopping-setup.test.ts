import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { getSetupChecklist } from "@/modules/identity";
import {
  addItem,
  getCurrentTrip,
  getListSettings,
  listLists,
  removeItem,
  removeRegularItem,
  saveRegularItem,
  saveShoppingSetup,
  setUpHouseShopping,
} from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 005, T019: the "Shopping" setup step (AC-7.1–7.3; research R9).

const fixtures = new Fixtures();
let admin: TestMember;
let adult: TestMember;
let other: TestMember;
let mainListId: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);
const refusal = (code: string) => expect.objectContaining({ code });

const shown = async () => {
  const { groups } = await as(admin, (tx) => getCurrentTrip(tx, mainListId));
  return groups.flatMap(({ group, items }) =>
    items.map((item) => ({ name: item.name, group, quantity: item.quantity })),
  );
};
const regulars = async () =>
  (await as(admin, (tx) => getListSettings(tx, mainListId))).regularItems.map((item) => ({
    name: item.name,
    group: item.group,
    defaultQuantity: item.defaultQuantity,
    isNotMust: item.isNotMust,
  }));

beforeAll(async () => {
  requireSupabaseApi();
  admin = await fixtures.moneyHouse("Setup house");
  await sql`update identity.members set role = 'admin' where id = ${admin.memberId}`.execute(
    fixtures.db,
  );
  adult = await fixtures.memberWithLogin(admin.houseId, "adult", "Setup adult");
  other = await fixtures.moneyHouse("Other setup house");
  await sql`update identity.members set role = 'admin' where id = ${other.memberId}`.execute(
    fixtures.db,
  );
  await as(admin, (tx) => setUpHouseShopping(tx));
  await as(other, (tx) => setUpHouseShopping(tx));
  mainListId = (await as(admin, (tx) => listLists(tx))).find((list) => list.isMain)!.id;
});

afterAll(() => fixtures.cleanUp());

describe("the Shopping setup step", () => {
  it("005 AC-7.3 an unfinished Shopping step is on the checklist, and finishing it twice adds nothing twice", async () => {
    // A house that existed before this feature, or skipped it: on the checklist, for admins.
    expect(await as(admin, getSetupChecklist)).toContain("shopping");
    expect(await as(adult, getSetupChecklist)).not.toContain("shopping");
    // An adult can't finish the house's step.
    await expect(
      as(adult, (tx) => saveShoppingSetup(tx, { items: [{ name: "Milk", group: "dairy" }] })),
    ).rejects.toEqual(refusal("not-allowed"));

    // An item already there before the step: a regular item, and one typed on the list.
    await as(admin, (tx) =>
      saveRegularItem(tx, { listId: mainListId, name: "Eggs", group: "dairy" }),
    );
    const { trip } = await as(admin, (tx) => getCurrentTrip(tx, mainListId));
    await as(admin, (tx) => addItem(tx, { tripId: trip.id, name: "bread", group: "bakery" }));

    const step = {
      items: [
        { name: "Milk", group: "dairy", quantity: "2" },
        { name: "EGGS", group: "dairy" },
        { name: "Bread", group: "bakery" },
        { name: "Bamba", group: "snacks", isNotMust: true },
        { name: "milk ", group: "dairy" },
      ],
    };
    await as(admin, (tx) => saveShoppingSetup(tx, step));
    expect(await as(admin, getSetupChecklist)).not.toContain("shopping");
    await as(admin, (tx) => saveShoppingSetup(tx, step));

    // Once each: Eggs stays the regular item it was; bread stays as typed on the list.
    expect(await regulars()).toEqual([
      { name: "Eggs", group: "dairy", defaultQuantity: null, isNotMust: false },
      { name: "Milk", group: "dairy", defaultQuantity: "2", isNotMust: false },
      { name: "Bread", group: "bakery", defaultQuantity: null, isNotMust: false },
      { name: "Bamba", group: "snacks", defaultQuantity: null, isNotMust: true },
    ]);
    const items = await shown();
    // Eggs, a regular item already, is on the list now too, as the regular item has it.
    expect(items.map((item) => item.name).sort()).toEqual(["Bamba", "Eggs", "Milk", "bread"]);
    // The other house has none of it, and its step is still to do.
    expect((await as(other, (tx) => listLists(tx))).find((list) => list.isMain)!.itemCount).toBe(0);
    expect(await as(other, getSetupChecklist)).toContain("shopping");
  });

  it("005 AC-7.2 saved items become regular items and are on the current list", async () => {
    await as(other, (tx) =>
      saveShoppingSetup(tx, {
        items: [
          { name: "Cucumbers", group: "produce" },
          { name: "Dog food", group: "other", quantity: "1 bag" },
          { name: "Biscuits", group: "snacks", isNotMust: true },
        ],
      }),
    );
    const otherMain = (await as(other, (tx) => listLists(tx))).find((list) => list.isMain)!.id;
    const settings = await as(other, (tx) => getListSettings(tx, otherMain));
    expect(settings.regularItems.map((item) => [item.name, item.group])).toEqual([
      ["Cucumbers", "produce"],
      ["Dog food", "other"],
      ["Biscuits", "snacks"],
    ]);
    const { groups } = await as(other, (tx) => getCurrentTrip(tx, otherMain));
    const items = groups.flatMap((group) => group.items);
    expect(items.map((item) => [item.name, item.quantity, item.isNotMust])).toEqual([
      ["Cucumbers", null, false],
      ["Biscuits", null, true],
      ["Dog food", "1 bag", false],
    ]);
    // Linked to their regular items, as a picked suggestion is.
    expect(items.every((item) => item.regularItemId !== null)).toBe(true);
    expect(await as(other, getSetupChecklist)).not.toContain("shopping");
  });

  it("005 AC-7.1 the admin can add their own item and change an item's group or quantity", async () => {
    // The choices made on the screen are what is saved (the screen is in tests/e2e/setup-shopping.spec.ts).
    const third = await fixtures.moneyHouse("Third setup house");
    await sql`update identity.members set role = 'admin' where id = ${third.memberId}`.execute(
      fixtures.db,
    );
    await as(third, (tx) => setUpHouseShopping(tx));
    await as(third, (tx) =>
      saveShoppingSetup(tx, {
        items: [
          { name: "Milk", group: "other", quantity: "3 cartons" },
          { name: "Hamster food", group: "pantry" },
        ],
      }),
    );
    const main = (await as(third, (tx) => listLists(tx))).find((list) => list.isMain)!.id;
    const settings = await as(third, (tx) => getListSettings(tx, main));
    expect(
      settings.regularItems.map((item) => [item.name, item.group, item.defaultQuantity]),
    ).toEqual([
      ["Milk", "other", "3 cartons"],
      ["Hamster food", "pantry", null],
    ]);
    // A bad group is refused.
    await expect(
      as(third, (tx) => saveShoppingSetup(tx, { items: [{ name: "Tea", group: "candy" }] })),
    ).rejects.toThrow();
  });

  it("saving with nothing ticked finishes the step", async () => {
    const fresh = await fixtures.moneyHouse("Empty setup house");
    await sql`update identity.members set role = 'admin' where id = ${fresh.memberId}`.execute(
      fixtures.db,
    );
    await as(fresh, (tx) => setUpHouseShopping(tx));
    expect(await as(fresh, getSetupChecklist)).toContain("shopping");
    await as(fresh, (tx) => saveShoppingSetup(tx, { items: [] }));
    expect(await as(fresh, getSetupChecklist)).not.toContain("shopping");
    const main = (await as(fresh, (tx) => listLists(tx))).find((list) => list.isMain)!;
    expect(main.itemCount).toBe(0);
  });

  it("a removed regular item or list item of the same name comes back once", async () => {
    const house = await fixtures.moneyHouse("Removed setup house");
    await sql`update identity.members set role = 'admin' where id = ${house.memberId}`.execute(
      fixtures.db,
    );
    await as(house, (tx) => setUpHouseShopping(tx));
    const main = (await as(house, (tx) => listLists(tx))).find((list) => list.isMain)!.id;
    // Tea was a regular item and was removed; coffee is a regular item taken off this list.
    const tea = await as(house, (tx) =>
      saveRegularItem(tx, { listId: main, name: "Tea", group: "pantry" }),
    );
    await as(house, (tx) => removeRegularItem(tx, tea));
    await as(house, (tx) => saveRegularItem(tx, { listId: main, name: "Coffee", group: "pantry" }));
    const { trip } = await as(house, (tx) => getCurrentTrip(tx, main));
    const { item } = await as(house, (tx) => addItem(tx, { tripId: trip.id, name: "Coffee" }));
    await as(house, (tx) => removeItem(tx, item.id));

    await as(house, (tx) =>
      saveShoppingSetup(tx, {
        items: [
          { name: "Tea", group: "drinks" },
          { name: "Coffee", group: "pantry" },
        ],
      }),
    );
    const settings = await as(house, (tx) => getListSettings(tx, main));
    expect(settings.regularItems.map((each) => [each.name, each.group])).toEqual([
      ["Coffee", "pantry"],
      ["Tea", "drinks"],
    ]);
    const { groups } = await as(house, (tx) => getCurrentTrip(tx, main));
    expect(groups.flatMap((group) => group.items.map((each) => each.name)).sort()).toEqual([
      "Coffee",
      "Tea",
    ]);
  });
});

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { withUserTransaction } from "@/lib/db/transaction";
import { createExpense, createStore, deleteCategory, setCategoryHidden } from "@/modules/finance";
import {
  addItem,
  createList,
  deleteList,
  getCurrentTrip,
  getListSettings,
  listDeleted,
  listLists,
  moveList,
  moveListsToCategory,
  moveRegularItem,
  removeRegularItem,
  reorderLists,
  reorderRegularItems,
  restoreList,
  saveRegularItem,
  setChecked,
  setUpHouseShopping,
  updateList,
} from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { finishAsShopper } from "./finish-as-shopper";

// Spec 005, T014: lists and regular items in the shopping module (AC-3.1,
// 3.2, 3.4–3.6), and lists that follow a deleted money category (research R6).

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let adult: MoneyMember;
let other: MoneyMember;
let store: string;
let mainListId: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const refusal = (code: string) => expect.objectContaining({ name: "ShoppingError", code });

async function itemNames(listId: string): Promise<string[]> {
  const trip = await as(adult, (tx) => getCurrentTrip(tx, listId));
  return trip.groups.flatMap((group) => group.items.map((item) => item.name));
}

async function currentTripId(listId: string): Promise<string> {
  return (await as(adult, (tx) => getCurrentTrip(tx, listId))).trip.id;
}

/** Ticks one item and finishes the list's current trip. */
async function shopAndFinish(listId: string, amount = "10"): Promise<string> {
  const tripId = await currentTripId(listId);
  const { item } = await as(adult, (tx) => addItem(tx, { tripId, name: `Bought ${Date.now()}` }));
  await as(adult, (tx) => setChecked(tx, item.id, true));
  await as(adult, (tx) =>
    finishAsShopper(tx, {
      tripId,
      storeId: store,
      mustAmount: amount,
      notMustAmount: "0",
      carryOverItemIds: [],
    }),
  );
  return tripId;
}

async function expenseCategories(tripId: string): Promise<string[]> {
  const { rows } = await sql<{ category_id: string }>`
    select category_id from finance.expenses
    where source = 'shopping' and source_id = ${tripId} and deleted_at is null`.execute(
    fixtures.db,
  );
  return rows.map((row) => row.category_id);
}

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Settings house");
  other = await fixtures.moneyHouse("Other settings house");
  await as(adult, (tx) => setUpHouseShopping(tx));
  await as(other, (tx) => setUpHouseShopping(tx));
  store = await as(adult, (tx) => createStore(tx, "Shufersal"));
  const lists = await as(adult, (tx) => listLists(tx));
  mainListId = lists.find((list) => list.isMain)!.id;
});

afterAll(() => fixtures.cleanUp());

describe("recurring lists (AC-3.4–3.6)", () => {
  it("005 AC-3.4 a new list has a name, a category and an empty current list", async () => {
    const listId = await as(adult, (tx) =>
      createList(tx, { name: "  Pharmacy  ", categoryId: adult.categories.health }),
    );
    const settings = await as(adult, (tx) => getListSettings(tx, listId));
    expect(settings).toEqual({
      id: listId,
      isMain: false,
      name: "Pharmacy",
      categoryId: adult.categories.health,
      regularItems: [],
    });
    expect(await itemNames(listId)).toEqual([]);
    // Last in the order, after Supermarket.
    const lists = await as(adult, (tx) => listLists(tx));
    expect(lists[0]!.isMain).toBe(true);
    expect(lists.at(-1)!.id).toBe(listId);

    // Unique in the house ignoring case and spaces; up to 40 characters.
    await expect(
      as(adult, (tx) => createList(tx, { name: "PHARMACY", categoryId: adult.categories.health })),
    ).rejects.toEqual(refusal("name-taken"));
    await expect(
      as(adult, (tx) =>
        createList(tx, { name: "x".repeat(41), categoryId: adult.categories.health }),
      ),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(
      as(adult, (tx) => createList(tx, { name: " ", categoryId: adult.categories.health })),
    ).rejects.toBeInstanceOf(ZodError);
    // Another house may use the same name.
    await expect(
      as(other, (tx) => createList(tx, { name: "Pharmacy", categoryId: other.categories.health })),
    ).resolves.toEqual(expect.any(String));
  });

  it("005 AC-3.4 a list's category is a visible category of the house", async () => {
    await as(adult, (tx) => setCategoryHidden(tx, adult.categories.gifts_events!, true));
    try {
      await expect(
        as(adult, (tx) =>
          createList(tx, { name: "Gifts", categoryId: adult.categories.gifts_events }),
        ),
      ).rejects.toEqual(refusal("not-found"));
    } finally {
      await as(adult, (tx) => setCategoryHidden(tx, adult.categories.gifts_events!, false));
    }
    await expect(
      as(adult, (tx) => createList(tx, { name: "Theirs", categoryId: other.categories.health })),
    ).rejects.toEqual(refusal("not-found"));
  });

  it("005 AC-3.5 a changed category applies to trips finished afterwards only", async () => {
    const listId = await as(adult, (tx) =>
      createList(tx, { name: "Butcher", categoryId: adult.categories.supermarket }),
    );
    const before = await shopAndFinish(listId);
    await as(adult, (tx) =>
      updateList(tx, { listId, name: "The butcher", categoryId: adult.categories.food_out }),
    );
    const after = await shopAndFinish(listId);

    expect(await expenseCategories(before)).toEqual([adult.categories.supermarket]);
    expect(await expenseCategories(after)).toEqual([adult.categories.food_out]);
    // The new name shows everywhere.
    const lists = await as(adult, (tx) => listLists(tx));
    expect(lists.find((list) => list.id === listId)!.name).toBe("The butcher");
  });

  it("005 AC-3.5 a list whose category is hidden keeps it and can still be renamed", async () => {
    const kids = adult.categories.kids_education!;
    const listId = await as(adult, (tx) => createList(tx, { name: "School", categoryId: kids }));
    await as(adult, (tx) => setCategoryHidden(tx, kids, true));
    try {
      // A settings form sends the category back as it is.
      await as(adult, (tx) =>
        updateList(tx, { listId, name: "School supplies", categoryId: kids }),
      );
      expect(await as(adult, (tx) => getListSettings(tx, listId))).toMatchObject({
        name: "School supplies",
        categoryId: kids,
      });
    } finally {
      await as(adult, (tx) => setCategoryHidden(tx, kids, false));
    }
  });

  it("005 AC-3.5 Supermarket can be renamed; the other lists can be reordered, Supermarket staying first", async () => {
    await as(adult, (tx) => updateList(tx, { listId: mainListId, name: "Weekly shop" }));
    expect((await as(adult, (tx) => getListSettings(tx, mainListId))).name).toBe("Weekly shop");
    // Empty: back to the translated "Supermarket". Only Supermarket may go without a name.
    await as(adult, (tx) => updateList(tx, { listId: mainListId, name: "  " }));
    expect((await as(adult, (tx) => getListSettings(tx, mainListId))).name).toBeNull();

    const others = (await as(adult, (tx) => listLists(tx)))
      .filter((list) => list.kind === "recurring" && !list.isMain)
      .map((list) => list.id);
    expect(others.length).toBeGreaterThan(1);
    await expect(
      as(adult, (tx) => updateList(tx, { listId: others[0], name: "" })),
    ).rejects.toEqual(refusal("invalid"));
    const reversed = [...others].reverse();
    await as(adult, (tx) => reorderLists(tx, reversed));
    const lists = await as(adult, (tx) => listLists(tx));
    expect(lists[0]!.id).toBe(mainListId);
    expect(lists.filter((list) => !list.isMain).map((list) => list.id)).toEqual(reversed);

    // Exactly those lists, each once.
    await expect(as(adult, (tx) => reorderLists(tx, reversed.slice(1)))).rejects.toEqual(
      refusal("invalid"),
    );
    await expect(as(adult, (tx) => reorderLists(tx, [mainListId, ...reversed]))).rejects.toEqual(
      refusal("invalid"),
    );
    await expect(
      as(adult, (tx) => reorderLists(tx, [...reversed, reversed[0]])),
    ).rejects.toBeInstanceOf(ZodError);
  });

  it("005 AC-3.6 Supermarket can't be deleted; another list is deleted and restored unchanged", async () => {
    await expect(as(adult, (tx) => deleteList(tx, mainListId))).rejects.toEqual(
      refusal("main-list"),
    );

    const listId = await as(adult, (tx) =>
      createList(tx, { name: "Market", categoryId: adult.categories.supermarket }),
    );
    await as(adult, (tx) =>
      saveRegularItem(tx, { listId, name: "Dates", group: "produce", defaultQuantity: "1 kg" }),
    );
    // Removed before the list is deleted: it stays removed after the restore.
    const olives = await as(adult, (tx) =>
      saveRegularItem(tx, { listId, name: "Olives", group: "pantry" }),
    );
    await as(adult, (tx) => removeRegularItem(tx, olives));
    const finished = await shopAndFinish(listId, "33");
    const tripId = await currentTripId(listId);
    await as(adult, (tx) => addItem(tx, { tripId, name: "Figs" }));
    const settingsBefore = await as(adult, (tx) => getListSettings(tx, listId));
    const itemsBefore = await itemNames(listId);
    expect(itemsBefore.sort()).toEqual(["Dates", "Figs"]);

    await as(adult, (tx) => deleteList(tx, listId));
    // Gone, with its current list and regular items; past trips and expenses stay.
    expect((await as(adult, (tx) => listLists(tx))).map((list) => list.id)).not.toContain(listId);
    await expect(as(adult, (tx) => getListSettings(tx, listId))).rejects.toEqual(
      refusal("not-found"),
    );
    await expect(as(adult, (tx) => getCurrentTrip(tx, listId))).rejects.toEqual(
      refusal("not-found"),
    );
    expect(await expenseCategories(finished)).toHaveLength(1);
    const { rows: past } = await sql<{ deleted_at: Date | null }>`
      select deleted_at from shopping.trips where id = ${finished}`.execute(fixtures.db);
    expect(past[0]!.deleted_at).toBeNull();
    const deleted = await as(adult, (tx) => listDeleted(tx));
    expect(deleted).toContainEqual(
      expect.objectContaining({ id: listId, kind: "recurring", name: "Market" }),
    );
    // Another house doesn't see it.
    expect((await as(other, (tx) => listDeleted(tx))).map((list) => list.id)).not.toContain(listId);
    await expect(as(other, (tx) => restoreList(tx, listId))).rejects.toEqual(refusal("not-found"));

    await as(adult, (tx) => restoreList(tx, listId));
    expect(await as(adult, (tx) => getListSettings(tx, listId))).toEqual(settingsBefore);
    expect((await itemNames(listId)).sort()).toEqual(itemsBefore);
    expect(await currentTripId(listId)).toBe(tripId);
    expect((await as(adult, (tx) => listDeleted(tx))).map((list) => list.id)).not.toContain(listId);
    const { rows: pastAfter } = await sql<{ deleted_at: Date | null }>`
      select deleted_at from shopping.trips where id = ${finished}`.execute(fixtures.db);
    expect(pastAfter[0]!.deleted_at).toBeNull();
    expect(await expenseCategories(finished)).toHaveLength(1);
  });

  it("005 AC-3.6 a restored list whose name was taken meanwhile is refused", async () => {
    const listId = await as(adult, (tx) =>
      createList(tx, { name: "Bakery", categoryId: adult.categories.supermarket }),
    );
    await as(adult, (tx) => deleteList(tx, listId));
    await as(adult, (tx) =>
      createList(tx, { name: "bakery", categoryId: adult.categories.supermarket }),
    );
    await expect(as(adult, (tx) => restoreList(tx, listId))).rejects.toEqual(refusal("name-taken"));
  });

  it("another house's list can't be changed or deleted", async () => {
    const theirs = await as(other, (tx) =>
      createList(tx, { name: "Their list", categoryId: other.categories.supermarket }),
    );
    await expect(
      as(adult, (tx) => updateList(tx, { listId: theirs, name: "Mine" })),
    ).rejects.toEqual(refusal("not-found"));
    await expect(as(adult, (tx) => deleteList(tx, theirs))).rejects.toEqual(refusal("not-found"));
    await expect(as(adult, (tx) => getListSettings(tx, theirs))).rejects.toEqual(
      refusal("not-found"),
    );
    await expect(
      as(adult, (tx) => saveRegularItem(tx, { listId: theirs, name: "Milk", group: "dairy" })),
    ).rejects.toEqual(refusal("not-found"));
  });
});

describe("regular items (AC-3.1, AC-3.2)", () => {
  it("005 AC-3.1 a regular item's name is unique in its list ignoring case and spaces", async () => {
    const listId = await as(adult, (tx) =>
      createList(tx, { name: "Greengrocer", categoryId: adult.categories.supermarket }),
    );
    const tomatoes = await as(adult, (tx) =>
      saveRegularItem(tx, {
        listId,
        name: "Cherry  tomatoes",
        group: "produce",
        defaultQuantity: "2 boxes",
        isNotMust: true,
      }),
    );
    await expect(
      as(adult, (tx) => saveRegularItem(tx, { listId, name: " cherry tomatoes ", group: "other" })),
    ).rejects.toEqual(refusal("name-taken"));
    // Another list may have the same name.
    await expect(
      as(adult, (tx) =>
        saveRegularItem(tx, { listId: mainListId, name: "Cherry tomatoes", group: "produce" }),
      ),
    ).resolves.toEqual(expect.any(String));
    // Up to 60 characters, a known group.
    await expect(
      as(adult, (tx) => saveRegularItem(tx, { listId, name: "x".repeat(61), group: "produce" })),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(
      as(adult, (tx) => saveRegularItem(tx, { listId, name: "Kale", group: "vegetables" })),
    ).rejects.toBeInstanceOf(ZodError);

    const cucumbers = await as(adult, (tx) =>
      saveRegularItem(tx, { listId, name: "Cucumbers", group: "produce" }),
    );
    const settings = await as(adult, (tx) => getListSettings(tx, listId));
    expect(settings.regularItems).toEqual([
      {
        id: tomatoes,
        name: "Cherry tomatoes",
        group: "produce",
        defaultQuantity: "2 boxes",
        isNotMust: true,
      },
      {
        id: cucumbers,
        name: "Cucumbers",
        group: "produce",
        defaultQuantity: null,
        isNotMust: false,
      },
    ]);

    // Changed, then reordered.
    await as(adult, (tx) =>
      saveRegularItem(tx, {
        listId,
        regularItemId: tomatoes,
        name: "Tomatoes",
        group: "produce",
        isNotMust: false,
      }),
    );
    // Left out, the not-must mark stays as it was.
    await as(adult, (tx) =>
      saveRegularItem(tx, {
        listId,
        regularItemId: cucumbers,
        name: "Cucumbers",
        group: "produce",
      }),
    );
    await as(adult, (tx) =>
      saveRegularItem(tx, { listId, regularItemId: tomatoes, name: "Tomatoes", group: "produce" }),
    );
    expect(
      (await as(adult, (tx) => getListSettings(tx, listId))).regularItems.map(
        (item) => item.isNotMust,
      ),
    ).toEqual([false, false]);
    await as(adult, (tx) => reorderRegularItems(tx, listId, [cucumbers, tomatoes]));
    expect(
      (await as(adult, (tx) => getListSettings(tx, listId))).regularItems.map((item) => item.name),
    ).toEqual(["Cucumbers", "Tomatoes"]);
    await expect(as(adult, (tx) => reorderRegularItems(tx, listId, [cucumbers]))).rejects.toEqual(
      refusal("invalid"),
    );

    // A removed name can be used again.
    await as(adult, (tx) => removeRegularItem(tx, cucumbers));
    await expect(
      as(adult, (tx) => saveRegularItem(tx, { listId, name: "CUCUMBERS", group: "produce" })),
    ).resolves.toEqual(expect.any(String));
    await expect(as(other, (tx) => removeRegularItem(tx, tomatoes))).rejects.toEqual(
      refusal("not-found"),
    );
  });

  it("005 AC-3.2 changing regular items leaves the current list alone and shapes the next", async () => {
    const listId = await as(adult, (tx) =>
      createList(tx, { name: "Weekend", categoryId: adult.categories.supermarket }),
    );
    // The first list started empty; a regular item added now waits for the next.
    const bread = await as(adult, (tx) =>
      saveRegularItem(tx, { listId, name: "Bread", group: "bakery" }),
    );
    const eggs = await as(adult, (tx) =>
      saveRegularItem(tx, { listId, name: "Eggs", group: "dairy", defaultQuantity: "12" }),
    );
    expect(await itemNames(listId)).toEqual([]);

    await shopAndFinish(listId);
    expect((await itemNames(listId)).sort()).toEqual(["Bread", "Eggs"]);

    // Renamed, removed and added on the current list's watch: the current list keeps its items.
    await as(adult, (tx) =>
      saveRegularItem(tx, { listId, regularItemId: bread, name: "Challah", group: "bakery" }),
    );
    await as(adult, (tx) => removeRegularItem(tx, eggs));
    await as(adult, (tx) => saveRegularItem(tx, { listId, name: "Wine", group: "drinks" }));
    expect((await itemNames(listId)).sort()).toEqual(["Bread", "Eggs"]);

    await shopAndFinish(listId);
    expect((await itemNames(listId)).sort()).toEqual(["Challah", "Wine"]);
  });

  it("a deleted list has no regular items to change", async () => {
    const listId = await as(adult, (tx) =>
      createList(tx, { name: "Short-lived", categoryId: adult.categories.supermarket }),
    );
    await as(adult, (tx) => deleteList(tx, listId));
    await expect(
      as(adult, (tx) => saveRegularItem(tx, { listId, name: "Milk", group: "dairy" })),
    ).rejects.toEqual(refusal("not-found"));
  });
});

describe("moving one place (T015)", () => {
  it("005 AC-3.1 a regular item moves one place, and two moves at once both count", async () => {
    const listId = await as(adult, (tx) =>
      createList(tx, { name: "Moves", categoryId: adult.categories.supermarket }),
    );
    const ids: string[] = [];
    for (const name of ["A", "B", "C"]) {
      ids.push(await as(adult, (tx) => saveRegularItem(tx, { listId, name, group: "other" })));
    }
    const names = async () =>
      (await as(adult, (tx) => getListSettings(tx, listId))).regularItems.map((item) => item.name);
    await as(adult, (tx) => moveRegularItem(tx, listId, ids[2], -1));
    expect(await names()).toEqual(["A", "C", "B"]);
    // At an end nothing moves.
    await as(adult, (tx) => moveRegularItem(tx, listId, ids[0], -1));
    expect(await names()).toEqual(["A", "C", "B"]);
    // Two at once: each waits for the other, so both moves happen.
    await Promise.all([
      as(adult, (tx) => moveRegularItem(tx, listId, ids[1], -1)),
      as(adult, (tx) => moveRegularItem(tx, listId, ids[0], 1)),
    ]);
    expect((await names()).sort()).toEqual(["A", "B", "C"]);
    expect(await names()).not.toEqual(["A", "C", "B"]);
    await expect(as(other, (tx) => moveRegularItem(tx, listId, ids[0], 1))).rejects.toEqual(
      refusal("not-found"),
    );
  });

  it("005 AC-3.5 a list moves one place; Supermarket can't be moved", async () => {
    const order = async () =>
      (await as(adult, (tx) => listLists(tx)))
        .filter((list) => list.kind === "recurring" && !list.isMain)
        .map((list) => list.id);
    const before = await order();
    const last = before.at(-1)!;
    await as(adult, (tx) => moveList(tx, last, -1));
    const after = await order();
    expect(after.indexOf(last)).toBe(before.length - 2);
    await as(adult, (tx) => moveList(tx, after[0]!, -1));
    expect(await order()).toEqual(after);
    await expect(as(adult, (tx) => moveList(tx, mainListId, 1))).rejects.toEqual(
      refusal("not-found"),
    );
  });
});

describe("lists follow a deleted category (research R6)", () => {
  it("deleting a category moves the lists that use it, deleted ones too", async () => {
    const leisure = adult.categories.leisure!;
    const live = await as(adult, (tx) => createList(tx, { name: "Camping", categoryId: leisure }));
    const gone = await as(adult, (tx) => createList(tx, { name: "Picnic", categoryId: leisure }));
    await as(adult, (tx) => deleteList(tx, gone));
    // In use, so money asks where its expenses go; the lists go there too.
    const expense = await as(adult, (tx) =>
      createExpense(tx, { amount: 1200, categoryId: leisure }),
    );

    // As money's delete-category action does: the same target, in one transaction.
    const moveTo = adult.categories.other!;
    await as(adult, async (tx) => {
      await deleteCategory(tx, leisure, moveTo);
      await moveListsToCategory(tx, leisure, moveTo);
    });
    const { rows } = await sql<{ category_id: string }>`
      select category_id from finance.expenses where id = ${expense}`.execute(fixtures.db);
    expect(rows[0]!.category_id).toBe(moveTo);
    expect((await as(adult, (tx) => getListSettings(tx, live))).categoryId).toBe(moveTo);
    await as(adult, (tx) => restoreList(tx, gone));
    expect((await as(adult, (tx) => getListSettings(tx, gone))).categoryId).toBe(moveTo);
  });

  it("lists are only ever moved to another category of the house", async () => {
    const car = adult.categories.car!;
    const listId = await as(adult, (tx) => createList(tx, { name: "Garage", categoryId: car }));
    for (const target of [other.categories.car, car, "00000000-0000-4000-8000-000000000000"]) {
      await expect(as(adult, (tx) => moveListsToCategory(tx, car, target))).rejects.toEqual(
        refusal("not-found"),
      );
    }
    expect((await as(adult, (tx) => getListSettings(tx, listId))).categoryId).toBe(car);
  });

  it("with nothing to move to, the lists are left with no category, and another house's lists are untouched", async () => {
    const clothes = adult.categories.clothes!;
    const listId = await as(adult, (tx) =>
      createList(tx, { name: "Clothes", categoryId: clothes }),
    );
    const theirs = await as(other, (tx) =>
      createList(tx, { name: "Their clothes", categoryId: other.categories.clothes }),
    );
    await as(adult, async (tx) => {
      await deleteCategory(tx, clothes, undefined);
      await moveListsToCategory(tx, clothes, null);
    });
    expect((await as(adult, (tx) => getListSettings(tx, listId))).categoryId).toBeNull();
    // Another house's id passed in changes nothing there.
    await as(adult, (tx) => moveListsToCategory(tx, other.categories.clothes, null));
    expect((await as(other, (tx) => getListSettings(tx, theirs))).categoryId).toBe(
      other.categories.clothes,
    );
  });
});

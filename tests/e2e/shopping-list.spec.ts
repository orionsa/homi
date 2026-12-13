import type { Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addShoppingTo,
  expect,
  houseOfTwo,
  test,
  tripItemsOf,
  type E2eHouse,
  type E2eNewcomer,
  type E2eShoppingList,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 005, T008: Shopping, a list's page, the add field and the item sheet
// (User Story 1), on both phone profiles and in both languages. Each test has
// a house of its own: the newcomer is its admin, so tests never share a list.

const TEXT = {
  he: {
    title: "קניות",
    supermarket: "סופרמרקט",
    lists: "רשימות",
    add: "הוספת פריט",
    count: (n: number) => (n === 1 ? "פריט אחד" : `${n} פריטים`),
    quantity: "כמות",
    note: "הערה",
    group: "קבוצה",
    save: "שמירה",
    remove: "הסרה מהרשימה",
    removed: "הוסר מהרשימה",
    restored: "חזר לרשימה",
    undo: "ביטול",
    close: "סגירה",
    tryAgain: "לנסות שוב",
    notSaved: "לא נשמר. אפשר לנסות שוב.",
    alreadyOnList: "הפריט כבר ברשימה. אפשר לשנות כאן את הכמות.",
    groups: {
      produce: "פירות וירקות",
      dairy: "מוצרי חלב וביצים",
      bakery: "לחם ומאפים",
      cleaning: "ניקיון ובית",
      other: "אחר",
    },
    milk: "חלב",
    milkTyped: "חל",
    bread: "לחם",
    tomatoes: "עגבניות",
    soap: "סבון כלים",
    batteries: "סוללות",
    bigOne: "הגדול",
    pharmacy: "בית מרקחת",
    noItems: "אין פריטים",
  },
  en: {
    title: "Shopping",
    supermarket: "Supermarket",
    lists: "Lists",
    add: "Add an item",
    count: (n: number) => (n === 1 ? "1 item" : `${n} items`),
    quantity: "Quantity",
    note: "Note",
    group: "Group",
    save: "Save",
    remove: "Remove from the list",
    removed: "Removed from the list",
    restored: "Back on the list",
    undo: "Undo",
    close: "Close",
    tryAgain: "Try again",
    notSaved: "Not saved. Try again.",
    alreadyOnList: "This is already on the list. You can change its quantity here.",
    groups: {
      produce: "Fruit and vegetables",
      dairy: "Dairy and eggs",
      bakery: "Bread and bakery",
      cleaning: "Cleaning and household",
      other: "Other",
    },
    milk: "Milk",
    milkTyped: "Mi",
    bread: "Bread",
    tomatoes: "Tomatoes",
    soap: "Dish soap",
    batteries: "Batteries",
    bigOne: "The big one",
    pharmacy: "Pharmacy",
    noItems: "No items",
  },
};

type Text = (typeof TEXT)["en"];

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** A house of its own, with its money categories and a Supermarket list. */
async function shoppingHouse(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
  shopping: Parameters<typeof addShoppingTo>[1] = {},
): Promise<{ house: E2eHouse; list: E2eShoppingList }> {
  const house = await houseOfTwo("Shopping house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId, shopping);
  return { house, list };
}

async function openList(page: Page, newcomer: E2eNewcomer, list: E2eShoppingList) {
  const path = `/shopping/lists/${list.listId}`;
  await signInTo(page, newcomer, path);
  await hydrated(page);
}

/** The group section named `group`, and the item buttons in it. */
const groupOf = (page: Page, group: string) => page.getByRole("region", { name: group });

/** An item's row on the list: a button named by everything on it. */
const itemRow = (page: Page, name: string) =>
  page.getByRole("main").getByRole("button", { name: new RegExp(`^\\W*${name}`) });

const addField = (page: Page, text: Text) => page.getByRole("combobox", { name: text.add });

const sheet = (page: Page) => page.getByRole("dialog");

/** Makes every server action the page sends fail, as if the connection dropped (AC-1.7). */
async function failActions(page: Page): Promise<() => Promise<void>> {
  const handler = async (route: import("@playwright/test").Route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      await route.abort("internetdisconnected");
    } else {
      await route.fallback();
    }
  };
  await page.route("**/*", handler);
  return () => page.unroute("**/*", handler);
}

test("005 AC-1.1 Shopping lists Supermarket first and the list groups its items", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    items: [
      { name: text.milk, group: "dairy" },
      { name: text.tomatoes, group: "produce" },
      { name: text.bread, group: "bakery" },
    ],
    // Older and ordered before it, yet Supermarket still comes first.
    otherLists: [text.pharmacy],
  });
  await signInTo(page, newcomer, "/shopping");
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: text.title })).toBeVisible();
  const lists = page.getByRole("list", { name: text.lists }).getByRole("listitem");
  await expect(lists.first()).toContainText(text.supermarket);
  await expect(lists.first()).toContainText(text.count(3));
  await expect(lists).toHaveCount(2);
  await expect(lists.nth(1)).toContainText(text.pharmacy);
  await expect(lists.nth(1)).toContainText(text.noItems);

  await lists.first().getByRole("button").click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);
  await expect(page.getByRole("heading", { level: 1, name: text.supermarket })).toBeVisible();
  await expect(itemRow(page, text.milk)).toBeVisible();
  // Each item under its group's heading.
  await expect(groupOf(page, text.groups.dairy).getByRole("button")).toHaveCount(1);
  await expect(groupOf(page, text.groups.dairy)).toContainText(text.milk);
  await expect(groupOf(page, text.groups.produce)).toContainText(text.tomatoes);
  await expect(groupOf(page, text.groups.bakery)).toContainText(text.bread);
});

test("005 AC-3.3 groups show in the fixed order", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  // Added out of order: Other, Cleaning, Dairy, Produce.
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    items: [
      { name: text.batteries, group: "other" },
      { name: text.soap, group: "cleaning" },
      { name: text.milk, group: "dairy" },
      { name: text.tomatoes, group: "produce" },
    ],
  });
  await openList(page, newcomer, list);
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([
    text.groups.produce,
    text.groups.dairy,
    text.groups.cleaning,
    text.groups.other,
  ]);
});

test("005 AC-1.2 a suggestion adds an item in one tap", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    regulars: [{ name: text.milk, group: "dairy", quantity: "2" }],
  });
  await openList(page, newcomer, list);
  await addField(page, text).pressSequentially(text.milkTyped);
  const suggestion = page.getByRole("option", { name: text.milk, exact: true });
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  // Added with its group and usual quantity.
  await expect(groupOf(page, text.groups.dairy)).toContainText(text.milk);
  await expect(itemRow(page, text.milk)).toContainText("2");
  await expect(page.getByRole("main")).toContainText(text.count(1));
  expect(await tripItemsOf(list.tripId)).toEqual([
    { name: text.milk, group: "dairy", quantity: "2", note: null },
  ]);
});

test("005 AC-1.3 a new typed item lands in Other and its group can change", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, testInfo);
  await openList(page, newcomer, list);
  // Enter adds what was typed.
  await addField(page, text).fill(text.batteries);
  await addField(page, text).press("Enter");
  await expect(groupOf(page, text.groups.other)).toContainText(text.batteries);
  await expect(addField(page, text)).toHaveValue("");
  // Ready for the next item: the field keeps the focus (and a phone its keyboard).
  await expect(addField(page, text)).toBeFocused();

  await itemRow(page, text.batteries).click();
  await sheet(page).getByLabel(text.group).selectOption({ label: text.groups.cleaning });
  await sheet(page).getByRole("button", { name: text.save }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(groupOf(page, text.groups.cleaning)).toContainText(text.batteries);
  await expect(groupOf(page, text.groups.other)).toHaveCount(0);
  expect((await tripItemsOf(list.tripId))[0]?.group).toBe("cleaning");
});

test("005 AC-1.4 quantity and note show on the item", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    items: [{ name: text.milk, group: "dairy" }],
  });
  await openList(page, newcomer, list);
  await itemRow(page, text.milk).click();
  await sheet(page).getByLabel(text.quantity).fill("3");
  await sheet(page).getByLabel(text.note).fill(text.bigOne);
  await sheet(page).getByRole("button", { name: text.save }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(itemRow(page, text.milk)).toContainText("3");
  await expect(itemRow(page, text.milk)).toContainText(text.bigOne);
  expect(await tripItemsOf(list.tripId)).toEqual([
    { name: text.milk, group: "dairy", quantity: "3", note: text.bigOne },
  ]);
});

test("005 AC-1.5 undo brings a removed item back", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    items: [
      { name: text.milk, group: "dairy", quantity: "2" },
      { name: text.bread, group: "bakery" },
    ],
  });
  await openList(page, newcomer, list);
  await itemRow(page, text.milk).click();
  await sheet(page).getByRole("button", { name: text.remove }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(itemRow(page, text.milk)).toHaveCount(0);
  await expect(page.getByText(text.removed).first()).toBeVisible();
  expect((await tripItemsOf(list.tripId)).map((item) => item.name)).toEqual([text.bread]);

  await page.getByRole("button", { name: text.undo }).click();
  await expect(page.getByText(text.restored).first()).toBeVisible();
  // Back as it was, quantity included.
  await expect(itemRow(page, text.milk)).toContainText("2");
  expect((await tripItemsOf(list.tripId)).map((item) => item.name).sort()).toEqual(
    [text.milk, text.bread].sort(),
  );
});

test("005 AC-1.7 an add, change, remove or undo that fails says it wasn't saved", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    items: [{ name: text.milk, group: "dairy" }],
  });
  await openList(page, newcomer, list);
  // Each failure's own message: the one before is closed first (Escape closes the newest).
  // Found by its element: while a sheet is open, what's outside it is hidden
  // from the accessibility tree that role queries read.
  const notSaved = page.locator("li").filter({ hasText: text.notSaved });
  const tryAgain = notSaved.getByText(text.tryAgain, { exact: true });
  const closeMessage = async () => {
    await page.keyboard.press("Escape");
    await expect(notSaved).toHaveCount(0);
  };
  let allowActions = await failActions(page);

  // Adding.
  await addField(page, text).fill(text.batteries);
  await addField(page, text).press("Enter");
  await expect(notSaved).toHaveCount(1);
  await expect(tryAgain).toBeVisible();
  await expect(itemRow(page, text.batteries)).toHaveCount(0);
  await closeMessage();

  // Changing: the sheet stays open with what was typed.
  await itemRow(page, text.milk).click();
  await sheet(page).getByLabel(text.quantity).fill("5");
  await sheet(page).getByRole("button", { name: text.save }).click();
  await expect(notSaved).toHaveCount(1);
  await expect(sheet(page).getByLabel(text.quantity)).toHaveValue("5");
  await closeMessage();
  await expect(sheet(page)).toBeVisible();

  // Removing: the sheet stays open, the item stays.
  await sheet(page).getByRole("button", { name: text.remove }).click();
  await expect(notSaved).toHaveCount(1);
  await closeMessage();
  await expect(sheet(page)).toBeVisible();
  await sheet(page).getByRole("button", { name: text.close }).click();
  await expect(itemRow(page, text.milk)).toBeVisible();
  await expect(itemRow(page, text.milk)).not.toContainText("5");
  expect(await tripItemsOf(list.tripId)).toEqual([
    { name: text.milk, group: "dairy", quantity: null, note: null },
  ]);

  // Undoing: removed while the connection works, then undone while it doesn't.
  await allowActions();
  await itemRow(page, text.milk).click();
  await sheet(page).getByRole("button", { name: text.remove }).click();
  await expect(itemRow(page, text.milk)).toHaveCount(0);
  allowActions = await failActions(page);
  await page.getByRole("button", { name: text.undo }).click();
  await expect(notSaved).toHaveCount(1);
  await expect(itemRow(page, text.milk)).toHaveCount(0);
  expect(await tripItemsOf(list.tripId)).toEqual([]);
  // "Try again" once the connection is back undoes it.
  await allowActions();
  await tryAgain.click();
  await expect(itemRow(page, text.milk)).toBeVisible();
  expect((await tripItemsOf(list.tripId)).map((item) => item.name)).toEqual([text.milk]);
});

test("005 AC-1.8 adding the same name opens the existing item", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    items: [{ name: text.batteries, group: "other", quantity: "4" }],
  });
  await openList(page, newcomer, list);
  // The same name, in other letters' case and with extra spaces.
  await addField(page, text).fill(`  ${text.batteries.toUpperCase()} `);
  await addField(page, text).press("Enter");
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).getByRole("status")).toHaveText(text.alreadyOnList);
  await expect(sheet(page).getByLabel(text.quantity)).toHaveValue("4");
  await sheet(page).getByLabel(text.quantity).fill("8");
  await sheet(page).getByRole("button", { name: text.save }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(itemRow(page, text.batteries)).toContainText("8");
  expect(await tripItemsOf(list.tripId)).toEqual([
    { name: text.batteries, group: "other", quantity: "8", note: null },
  ]);
});

import type { Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addShoppingTo,
  currentTripOf,
  expect,
  houseOfTwo,
  test,
  tripItemsOf,
  type E2eNewcomer,
  type E2eShoppingList,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 005, T015: a list's settings, a new list and Shopping settings
// (AC-3.1, 3.2, 3.4–3.6), on both phone profiles and in both languages.
// Each test has a house of its own.

const TEXT = {
  he: {
    listSettings: "הגדרות רשימה",
    shoppingSettings: "הגדרות קניות",
    name: "שם",
    category: "קטגוריה בכספים",
    save: "שמירה",
    itemGroup: "קבוצה",
    itemQuantity: "כמות רגילה",
    itemNotMust: "לא הכרחי (פינוק, לא צורך)",
    add: "הוספה",
    notMust: "לא הכרחי",
    edit: (name: string) => `שינוי ${name}`,
    moveUp: (name: string) => `הזזת ${name} למעלה`,
    moveDown: (name: string) => `הזזת ${name} למטה`,
    remove: "הסרה",
    regular: "פריטים קבועים",
    addRegular: "הוספת פריט קבוע",
    saved: "נשמר.",
    addList: "הוספת רשימה",
    deleteList: "מחיקת הרשימה",
    deleted: "נמחקו",
    restore: (name: string) => `שחזור ${name}`,
    undo: "ביטול",
    health: "בריאות",
    dairy: "מוצרי חלב וביצים",
    supermarket: "סופרמרקט",
    lists: "רשימות",
    oatMilk: "חלב שיבולת שועל",
    bamba: "במבה",
    bread: "לחם",
    pharmacy: "בית מרקחת",
    pharmacyRenamed: "סופר־פארם",
    market: "שוק",
  },
  en: {
    listSettings: "List settings",
    shoppingSettings: "Shopping settings",
    name: "Name",
    category: "Category in money",
    save: "Save",
    itemGroup: "Group",
    itemQuantity: "Default quantity",
    itemNotMust: "Not-must (a treat, not a need)",
    add: "Add",
    notMust: "Not-must",
    edit: (name: string) => `Change ${name}`,
    moveUp: (name: string) => `Move ${name} up`,
    moveDown: (name: string) => `Move ${name} down`,
    remove: "Remove",
    regular: "Regular items",
    addRegular: "Add a regular item",
    saved: "Saved.",
    addList: "Add list",
    deleteList: "Delete list",
    deleted: "Deleted",
    restore: (name: string) => `Restore ${name}`,
    undo: "Undo",
    health: "Health",
    dairy: "Dairy and eggs",
    supermarket: "Supermarket",
    lists: "Lists",
    oatMilk: "Oat milk",
    bamba: "Bamba",
    bread: "Bread",
    pharmacy: "Pharmacy",
    pharmacyRenamed: "Super-Pharm",
    market: "Market",
  },
};
type Text = (typeof TEXT)["en"];

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

async function house(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
  options: Parameters<typeof addShoppingTo>[1] = {},
): Promise<E2eShoppingList> {
  const made = await houseOfTwo("Settings house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(made.houseId);
  return addShoppingTo(made.houseId, options);
}

async function open(page: Page, newcomer: E2eNewcomer, path: string) {
  await signInTo(page, newcomer, path);
  await hydrated(page);
}

/** The regular items' names in their order (from each one's "Change …" button). */
const regularNames = async (page: Page, text: Text) => {
  const labels = await page
    .getByRole("list", { name: text.regular })
    .getByRole("listitem")
    .evaluateAll((items) =>
      items.map((item) => item.querySelector("button")?.getAttribute("aria-label") ?? ""),
    );
  return labels.map((label) => label.replace(text.edit(""), ""));
};

/** The Shopping page's list names, in order. */
const shoppingLists = (page: Page) =>
  page
    .getByRole("main")
    .getByRole("list")
    .first()
    .getByRole("listitem")
    .evaluateAll((items) => items.map((item) => item.textContent ?? ""));

test("005 AC-3.1 regular items can be added, changed, marked not-must and reordered", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const list = await house(newcomer, outsider, testInfo, {
    regulars: [{ name: text.bread, group: "bakery" }],
  });
  // From the list: its settings.
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  await page.getByRole("link", { name: text.listSettings }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}/settings`);
  await hydrated(page);

  // Add oat milk in Dairy, 2 of them; and Bamba, not-must.
  const form = page.getByRole("form", { name: text.addRegular });
  await form.getByLabel(text.name, { exact: true }).fill(text.oatMilk);
  await form.getByLabel(text.itemGroup).selectOption({ label: text.dairy });
  await form.getByLabel(text.itemQuantity).fill("2");
  await form.getByRole("button", { name: text.add, exact: true }).click();
  await expect(page.getByRole("button", { name: text.edit(text.oatMilk) })).toBeVisible();
  await form.getByLabel(text.name, { exact: true }).fill(text.bamba);
  await form.getByRole("button", { name: text.add, exact: true }).click();
  await expect(page.getByRole("button", { name: text.edit(text.bamba) })).toBeVisible();

  // Change Bamba: not-must.
  await page.getByRole("button", { name: text.edit(text.bamba) }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("checkbox", { name: text.itemNotMust }).click();
  await sheet.getByRole("button", { name: text.save, exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("button", { name: text.edit(text.bamba) })).toContainText(
    text.notMust,
  );

  // Reorder: Bamba up to the top, the first move by keyboard.
  await expect.poll(() => regularNames(page, text)).toEqual([text.bread, text.oatMilk, text.bamba]);
  await page.getByRole("button", { name: text.moveUp(text.bamba) }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => regularNames(page, text)).toEqual([text.bread, text.bamba, text.oatMilk]);
  await page.getByRole("button", { name: text.moveUp(text.bamba) }).click();
  await expect.poll(() => regularNames(page, text)).toEqual([text.bamba, text.bread, text.oatMilk]);
  await expect(page.getByRole("button", { name: text.edit(text.oatMilk) })).toContainText(
    text.dairy,
  );
  await expect(page.getByRole("button", { name: text.edit(text.oatMilk) })).toContainText("2");

  // Remove one.
  await page.getByRole("button", { name: text.edit(text.bread) }).click();
  await page.getByRole("dialog").getByRole("button", { name: text.remove }).click();
  await expect(page.getByRole("button", { name: text.edit(text.bread) })).toHaveCount(0);
});

test("005 AC-3.2 the current list doesn't change when regular items do", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const list = await house(newcomer, outsider, testInfo, {
    items: [{ name: text.bread, group: "bakery" }],
    regulars: [{ name: text.bread, group: "bakery" }],
  });
  await open(page, newcomer, `/shopping/lists/${list.listId}/settings`);
  const form = page.getByRole("form", { name: text.addRegular });
  await form.getByLabel(text.name, { exact: true }).fill(text.oatMilk);
  await form.getByRole("button", { name: text.add, exact: true }).click();
  await expect(page.getByRole("button", { name: text.edit(text.oatMilk) })).toBeVisible();
  await page.getByRole("button", { name: text.edit(text.bread) }).click();
  await page.getByRole("dialog").getByRole("button", { name: text.remove }).click();
  await expect(page.getByRole("button", { name: text.edit(text.bread) })).toHaveCount(0);

  // The current list is as it was.
  expect((await tripItemsOf(await currentTripOf(list.listId))).map((item) => item.name)).toEqual([
    text.bread,
  ]);
  await page.goto(`/shopping/lists/${list.listId}`);
  await hydrated(page);
  await expect(page.getByRole("main").getByText(text.oatMilk)).toHaveCount(0);
});

test("005 AC-3.4 a new recurring list appears with its category", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await house(newcomer, outsider, testInfo);
  await open(page, newcomer, "/shopping");
  await page.getByRole("link", { name: text.shoppingSettings }).click();
  await page.waitForURL((url) => url.pathname === "/shopping/settings");
  await hydrated(page);
  await page.getByRole("link", { name: text.addList }).click();
  await page.waitForURL((url) => url.pathname === "/shopping/lists/new");
  await hydrated(page);

  await page.getByLabel(text.name, { exact: true }).fill(text.pharmacy);
  await page.getByLabel(text.category).selectOption({ label: text.health });
  await page.getByRole("button", { name: text.addList }).click();
  // Its settings, to add regular items, with the category chosen.
  await page.waitForURL(/\/shopping\/lists\/[^/]+\/settings$/);
  await hydrated(page);
  await expect(page.getByLabel(text.category)).toHaveValue(
    (await page
      .getByLabel(text.category)
      .locator(`option:text-is("${text.health}")`)
      .getAttribute("value")) ?? "",
  );
  await expect(page.getByLabel(text.name, { exact: true }).first()).toHaveValue(text.pharmacy);

  // And on Shopping, after Supermarket.
  await page.goto("/shopping");
  await hydrated(page);
  const lists = await shoppingLists(page);
  expect(lists[0]).toContain(text.supermarket);
  expect(lists[1]).toContain(text.pharmacy);
});

test("005 AC-3.5 renaming and reordering lists shows everywhere", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const list = await house(newcomer, outsider, testInfo, {
    otherLists: [text.pharmacy, text.market],
  });
  const [pharmacy] = list.others;
  // Rename Pharmacy.
  await open(page, newcomer, `/shopping/lists/${pharmacy!.listId}/settings`);
  const name = page.getByLabel(text.name, { exact: true }).first();
  await name.fill(text.pharmacyRenamed);
  await page.getByRole("button", { name: text.save, exact: true }).first().click();
  await expect(page.getByText(text.saved, { exact: true })).toBeVisible();

  // Rename Supermarket, then empty it again: the translated name is back.
  await page.goto(`/shopping/lists/${list.listId}/settings`);
  await hydrated(page);
  await expect(page.getByRole("button", { name: text.deleteList })).toHaveCount(0);
  const mainName = page.getByLabel(text.name, { exact: true }).first();
  await mainName.fill("Weekly");
  await page.getByRole("button", { name: text.save, exact: true }).first().click();
  await expect(page.getByText(text.saved, { exact: true })).toBeVisible();
  await page.goto("/shopping");
  await hydrated(page);
  expect((await shoppingLists(page))[0]).toContain("Weekly");
  await page.goto(`/shopping/lists/${list.listId}/settings`);
  await hydrated(page);
  await page.getByLabel(text.name, { exact: true }).first().fill("");
  await page.getByRole("button", { name: text.save, exact: true }).first().click();
  await expect(page.getByText(text.saved, { exact: true })).toBeVisible();

  // Reorder in Shopping settings: Market up, above the renamed Pharmacy.
  await page.goto("/shopping/settings");
  await hydrated(page);
  await page.getByRole("button", { name: text.moveUp(text.market) }).click();
  await expect(page.getByRole("button", { name: text.moveUp(text.market) })).toBeDisabled();
  await page.goto("/shopping");
  await hydrated(page);
  const lists = await shoppingLists(page);
  // Supermarket's translated name again, then the new order.
  expect(lists[0]).toContain(text.supermarket);
  expect(lists[1]).toContain(text.market);
  expect(lists[2]).toContain(text.pharmacyRenamed);
});

test("005 AC-3.6 a deleted list comes back from Deleted, and Supermarket has no Delete", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const list = await house(newcomer, outsider, testInfo, { otherLists: [text.pharmacy] });
  await open(page, newcomer, `/shopping/lists/${list.listId}/settings`);
  await expect(page.getByRole("button", { name: text.deleteList })).toHaveCount(0);

  const [pharmacy] = list.others;
  await page.goto(`/shopping/lists/${pharmacy!.listId}/settings`);
  await hydrated(page);
  await page.getByRole("button", { name: text.deleteList }).click();
  await page.waitForURL((url) => url.pathname === "/shopping");
  await hydrated(page);
  expect((await shoppingLists(page)).join(" ")).not.toContain(text.pharmacy);

  // "Undo" brings it straight back.
  await page.getByRole("button", { name: text.undo }).click();
  await expect(page.getByRole("main").getByText(text.pharmacy)).toBeVisible();

  // Deleted again; restored from Shopping settings → Deleted, with its current list.
  await page.goto(`/shopping/lists/${pharmacy!.listId}/settings`);
  await hydrated(page);
  await page.getByRole("button", { name: text.deleteList }).click();
  await page.waitForURL((url) => url.pathname === "/shopping");
  await page.goto("/shopping/settings");
  await hydrated(page);
  await page.getByRole("button", { name: text.restore(text.pharmacy) }).click();
  await expect(page.getByRole("button", { name: text.restore(text.pharmacy) })).toHaveCount(0);
  expect(await currentTripOf(pharmacy!.listId)).toBe(pharmacy!.tripId);
  await page.goto("/shopping");
  await hydrated(page);
  expect((await shoppingLists(page)).join(" ")).toContain(text.pharmacy);
});

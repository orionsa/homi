import type { Browser, BrowserContext, Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addQuickListTo,
  addShoppingTo,
  addTripItem,
  expect,
  houseOfTwo,
  isFinished,
  listStateOf,
  test,
  tripExpensesOf,
  tripItemsOf,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { firstJoin, hydrated, isHebrew, openAfterSave, signInTo } from "./helpers";

// Spec 005, T016: quick lists (AC-4.1–4.4), on both phone profiles and in
// both languages. Each test has a house of its own.

const TEXT = {
  he: {
    quickList: "רשימה מהירה",
    create: "יצירת רשימה מהירה",
    name: "שם (לא חובה)",
    lists: "רשימות",
    add: "הוספת פריט",
    finish: "סיום קנייה",
    store: "חנות",
    must: "סכום הכרחי",
    notMust: "סכום לא הכרחי",
    category: "קטגוריה",
    save: "סיום והוספה לכספים",
    done: "הקנייה הסתיימה",
    moveTo: "להוסיף אל",
    moveNowhere: "לא להוסיף",
    supermarketCategory: "סופר ופארם",
    finishedHere: "הרשימה המהירה הזאת הסתיימה",
    toShopping: "חזרה לקניות",
    quantity: "כמות",
    saveItem: "שמירה",
    remove: "הסרה מהרשימה",
    supermarket: "סופרמרקט",
    pharmacy: "בית מרקחת",
    health: "בריאות",
    deleteList: "מחיקת הרשימה",
    restore: (name: string) => `שחזור ${name}`,
    party: "יום הולדת",
    candles: "נרות",
    balloons: "בלונים",
    cake: "עוגה",
    plasters: "פלסטרים",
    shufersal: "שופרסל",
  },
  en: {
    quickList: "Quick list",
    create: "Create quick list",
    name: "Name (optional)",
    lists: "Lists",
    add: "Add an item",
    finish: "Finish shopping",
    store: "Store",
    must: "Must amount",
    notMust: "Not-must amount",
    category: "Category",
    save: "Finish and add to money",
    done: "Shopping finished",
    moveTo: "Add them to",
    moveNowhere: "Don't add them",
    supermarketCategory: "Supermarket and pharmacy",
    finishedHere: "This quick list is finished",
    toShopping: "Back to Shopping",
    quantity: "Quantity",
    saveItem: "Save",
    remove: "Remove from the list",
    supermarket: "Supermarket",
    pharmacy: "Pharmacy",
    health: "Health",
    deleteList: "Delete list",
    restore: (name: string) => `Restore ${name}`,
    party: "Birthday",
    candles: "Candles",
    balloons: "Balloons",
    cake: "Cake",
    plasters: "Plasters",
    shufersal: "Shufersal",
  },
};

type Text = (typeof TEXT)["en"];

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** Today in Israel, as the screens show it: "13/12/2026". */
const todayShown = () =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());

/** A house with its categories and Supermarket list (and any other recurring lists). */
async function house(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
  otherLists: string[] = [],
): Promise<{ made: E2eHouse; supermarket: Awaited<ReturnType<typeof addShoppingTo>> }> {
  const made = await houseOfTwo("Quick house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(made.houseId);
  const supermarket = await addShoppingTo(made.houseId, { otherLists });
  return { made, supermarket };
}

/** The names of Shopping's lists, as shown. */
async function shoppingLists(page: Page, text: Text): Promise<string> {
  return (await page.getByRole("list", { name: text.lists }).innerText()).replace(/\s+/g, " ");
}

/** Fills the finish form: a new store typed in, and both amounts. */
async function fill(page: Page, text: Text, must: string, notMust: string) {
  const store = page.getByRole("combobox", { name: text.store });
  await store.fill(text.shufersal);
  await page.getByRole("option", { name: new RegExp(text.shufersal) }).click();
  await page.getByLabel(text.must, { exact: true }).fill(must);
  await page.getByLabel(text.notMust, { exact: true }).fill(notMust);
}

/** A phone of its own (a new browser context), with the project's device and language. */
async function phone(browser: Browser, testInfo: TestInfo): Promise<BrowserContext> {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale } =
    testInfo.project.use;
  return browser.newContext({
    viewport,
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    locale,
    baseURL: testInfo.project.use.baseURL,
  });
}

const row = (page: Page, name: string) =>
  page.getByRole("main").getByRole("button", { name: new RegExp(`^\\W*${name}`) });

test("005 AC-4.1 a quick list without a name shows Quick list and the date", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await house(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/shopping");
  await hydrated(page);

  // Without a name.
  await page.getByRole("link", { name: text.quickList }).click();
  await page.waitForURL((url) => url.pathname === "/shopping/quick/new");
  await hydrated(page);
  await page.getByRole("button", { name: text.create }).click();
  await page.waitForURL((url) => /^\/shopping\/lists\/[^/]+$/.test(url.pathname));
  const unnamed = `${text.quickList} · ${todayShown()}`;
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(unnamed);

  // With a name.
  await openAfterSave(page, "/shopping/quick/new");
  await hydrated(page);
  await page.getByLabel(text.name).fill(`  ${text.party}  `);
  await page.getByRole("button", { name: text.create }).click();
  await page.waitForURL((url) => /^\/shopping\/lists\/[^/]+$/.test(url.pathname));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(text.party);

  // Both on Shopping, after Supermarket.
  await openAfterSave(page, "/shopping");
  await hydrated(page);
  const shown = await shoppingLists(page, text);
  expect(shown.indexOf(text.supermarket)).toBeLessThan(shown.indexOf(unnamed));
  expect(shown.indexOf(unnamed)).toBeLessThan(shown.indexOf(text.party));
});

test("005 AC-4.2 a quick list's items are shared live like any list", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(90_000);
  const text = TEXT[languageOf(testInfo)];
  const { made } = await house(newcomer, outsider, testInfo);
  const quick = await addQuickListTo(made.houseId, {
    goingBy: made.adminId,
    name: text.party,
  });
  const secondContext = await phone(browser, testInfo);
  try {
    const second = await secondContext.newPage();
    for (const [each, login] of [
      [page, newcomer],
      [second, outsider],
    ] as const) {
      const joined = firstJoin(each, made.houseId);
      await signInTo(each, login, `/shopping/lists/${quick.listId}`);
      await hydrated(each);
      expect(await joined).toBe("ok");
    }

    await page.getByRole("combobox", { name: text.add }).fill(text.candles);
    await page.getByRole("combobox", { name: text.add }).press("Enter");
    await expect(row(second, text.candles)).toBeVisible({ timeout: 3_000 });

    await second.getByRole("combobox", { name: text.add }).fill(text.balloons);
    await second.getByRole("combobox", { name: text.add }).press("Enter");
    await expect(row(page, text.balloons)).toBeVisible({ timeout: 3_000 });

    // Changing and removing show on the other phone too.
    await row(page, text.candles).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel(text.quantity).fill("12");
    await sheet.getByRole("button", { name: text.saveItem }).click();
    await expect(sheet).toBeHidden();
    await expect(row(second, text.candles)).toContainText("12", { timeout: 3_000 });
    await row(page, text.balloons).click();
    await sheet.getByRole("button", { name: text.remove }).click();
    await expect(row(second, text.balloons)).toHaveCount(0, { timeout: 3_000 });
  } finally {
    await secondContext.close();
  }
});

test("005 AC-4.3 a quick list finished on another phone says so on this one", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(90_000);
  const text = TEXT[languageOf(testInfo)];
  const { made } = await house(newcomer, outsider, testInfo);
  const quick = await addQuickListTo(made.houseId, {
    goingBy: made.adminId,
    name: text.party,
    items: [{ name: text.candles, group: "other", checkedBy: made.adminId }],
  });
  const secondContext = await phone(browser, testInfo);
  try {
    // Phone 2 has the finish form open; phone 1 finishes.
    const second = await secondContext.newPage();
    const joined = firstJoin(second, made.houseId);
    await signInTo(second, outsider, `/shopping/lists/${quick.listId}/finish`);
    await hydrated(second);
    expect(await joined).toBe("ok");
    await signInTo(page, newcomer, `/shopping/lists/${quick.listId}/finish`);
    await hydrated(page);
    await fill(page, text, "30", "0");
    await page.getByRole("button", { name: text.save }).click();
    await page.waitForURL((url) => url.pathname === "/shopping");

    await expect(second.getByText(text.finishedHere)).toBeVisible({ timeout: 3_000 });
    await second.getByRole("link", { name: text.toShopping }).click();
    await second.waitForURL((url) => url.pathname === "/shopping");
    expect(await tripExpensesOf(quick.tripId)).toHaveLength(1);
  } finally {
    await secondContext.close();
  }
});

test("005 AC-4.3 finishing a quick list uses the chosen category and archives it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { made } = await house(newcomer, outsider, testInfo);
  const quick = await addQuickListTo(made.houseId, {
    goingBy: made.adminId,
    name: text.party,
    items: [{ name: text.candles, group: "other", checkedBy: made.adminId }],
  });
  await signInTo(page, newcomer, `/shopping/lists/${quick.listId}`);
  await hydrated(page);
  // A quick list has no settings, but can be deleted.
  await expect(page.getByRole("button", { name: text.deleteList })).toBeVisible();
  await page.getByRole("link", { name: text.finish }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${quick.listId}/finish`);
  await hydrated(page);

  // The category starts on Supermarket and can be changed.
  const category = page.getByLabel(text.category, { exact: true });
  await expect(category.locator("option:checked")).toHaveText(text.supermarketCategory);
  await category.selectOption({ label: text.health });
  await fill(page, text, "30", "0");
  await page.getByRole("button", { name: text.save }).click();

  // Back on Shopping, where the finished quick list is gone; no new list starts.
  await page.waitForURL((url) => url.pathname === "/shopping");
  await expect(page.getByText(text.done).first()).toBeVisible();
  await hydrated(page);
  expect(await shoppingLists(page, text)).not.toContain(text.party);
  expect(await isFinished(quick.tripId)).toBe(true);
  expect(await listStateOf(quick.listId)).toEqual({ archived: true, deleted: false });
  expect(await tripExpensesOf(quick.tripId)).toEqual([
    expect.objectContaining({ amount: 3000, isMust: true, categoryKey: "health" }),
  ]);
});

test("005 AC-4.3 a quick list's unchecked items go to the chosen recurring list, skipping names already there", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { made, supermarket } = await house(newcomer, outsider, testInfo, [text.pharmacy]);
  const [pharmacy] = supermarket.others;
  const quick = await addQuickListTo(made.houseId, {
    goingBy: made.adminId,
    items: [
      { name: text.cake, group: "bakery", checkedBy: made.adminId },
      { name: text.candles, group: "other" },
      { name: text.plasters, group: "personal_care" },
      { name: text.balloons, group: "other" },
    ],
  });
  // Plasters are already on the pharmacy's list; another open quick list isn't offered.
  await addTripItem(made.houseId, pharmacy!.tripId, {
    name: text.plasters,
    group: "personal_care",
  });
  await addQuickListTo(made.houseId);
  await signInTo(page, newcomer, `/shopping/lists/${quick.listId}/finish`);
  await hydrated(page);

  // Recurring lists only, Supermarket first.
  const moveTo = page.getByLabel(text.moveTo, { exact: true });
  await expect(moveTo.locator("option")).toHaveText([
    text.supermarket,
    text.pharmacy,
    text.moveNowhere,
  ]);
  await moveTo.selectOption({ label: text.pharmacy });
  await page.getByRole("checkbox", { name: text.balloons }).uncheck();
  await fill(page, text, "50", "0");
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/shopping");

  expect(await listStateOf(quick.listId)).toEqual({ archived: true, deleted: false });
  const names = (await tripItemsOf(pharmacy!.tripId)).map((item) => item.name);
  expect(names.sort()).toEqual([text.candles, text.plasters].sort());
  expect((await tripItemsOf(supermarket.tripId)).map((item) => item.name)).toEqual([]);
});

test("005 AC-4.4 a deleted quick list comes back from Deleted", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { made } = await house(newcomer, outsider, testInfo);
  const quick = await addQuickListTo(made.houseId, {
    goingBy: made.adminId,
    name: text.party,
    items: [{ name: text.candles, group: "other" }],
  });
  await signInTo(page, newcomer, `/shopping/lists/${quick.listId}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.deleteList }).click();
  await page.waitForURL((url) => url.pathname === "/shopping");
  await hydrated(page);
  expect(await shoppingLists(page, text)).not.toContain(text.party);
  expect(await listStateOf(quick.listId)).toEqual({ archived: false, deleted: true });

  await openAfterSave(page, "/shopping/settings");
  await hydrated(page);
  await page.getByRole("button", { name: text.restore(text.party) }).click();
  await expect(page.getByRole("button", { name: text.restore(text.party) })).toHaveCount(0);
  await openAfterSave(page, "/shopping");
  await hydrated(page);
  expect(await shoppingLists(page, text)).toContain(text.party);
  await openAfterSave(page, `/shopping/lists/${quick.listId}`);
  await expect(row(page, text.candles)).toBeVisible();
});

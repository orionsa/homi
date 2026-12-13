import type { Browser, BrowserContext, Page, Route, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addShoppingTo,
  addTripItem,
  currentTripOf,
  expect,
  houseOfTwo,
  isFinished,
  setListCategory,
  test,
  tripExpensesOf,
  tripItemsOf,
  type E2eHouse,
  type E2eNewcomer,
  type E2eShoppingList,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 005, T013: the finish form and the expense's link back to its trip
// (AC-2.4–2.9), on both phone profiles and in both languages. Each test has
// a house of its own: the newcomer is its admin and the outsider its other
// adult.

const TEXT = {
  he: {
    finish: "סיום קנייה",
    storeRequired: "צריך לבחור חנות, או להקליד חדשה.",
    store: "חנות",
    must: "סכום הכרחי",
    notMust: "סכום לא הכרחי",
    category: "סופר ופארם",
    paidBy: "שולם על ידך",
    carryTitle: "לא נקנו",
    save: "סיום והוספה לכספים",
    noCostTitle: "קנייה בלי עלות?",
    noCostConfirm: "סיום בלי עלות",
    done: "הקנייה הסתיימה",
    carriedOver: "מהפעם הקודמת",
    alreadyFinished: "הקנייה הזאת כבר הסתיימה",
    toNewList: "לרשימה החדשה",
    fromTrip: "מקנייה",
    milk: "חלב",
    tomatoes: "עגבניות",
    soap: "סבון כלים",
    shufersal: "שופרסל",
    enterAmount: "הזינו סכום.",
    categoryPick: "קטגוריה",
    categoryRequired: "צריך לבחור קטגוריה.",
    cancel: "ביטול",
    bread: "לחם",
  },
  en: {
    finish: "Finish shopping",
    storeRequired: "Choose a store, or type a new one.",
    store: "Store",
    must: "Must amount",
    notMust: "Not-must amount",
    category: "Supermarket and pharmacy",
    paidBy: "Paid by you",
    carryTitle: "Not bought",
    save: "Finish and add to money",
    noCostTitle: "No cost for this trip?",
    noCostConfirm: "Finish with no cost",
    done: "Shopping finished",
    carriedOver: "Carried over",
    alreadyFinished: "This trip was already finished",
    toNewList: "Go to the new list",
    fromTrip: "From a shopping trip",
    milk: "Milk",
    tomatoes: "Tomatoes",
    soap: "Dish soap",
    shufersal: "Shufersal",
    enterAmount: "Enter an amount.",
    categoryPick: "Category",
    categoryRequired: "Choose a category.",
    cancel: "Cancel",
    bread: "Bread",
  },
};

type Text = (typeof TEXT)["en"];

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** Today in Israel, as the form shows it: "13/12/2026". */
const todayShown = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());
  return parts;
};

/** A house whose Supermarket list has milk in the cart, and tomatoes and dish soap not bought. */
async function shoppingHouse(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  text: Text,
  testInfo: TestInfo,
): Promise<{ house: E2eHouse; list: E2eShoppingList }> {
  const house = await houseOfTwo("Finishing house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId, {
    items: [
      { name: text.milk, group: "dairy", checkedBy: house.adminId },
      { name: text.tomatoes, group: "produce" },
      { name: text.soap, group: "cleaning" },
    ],
  });
  return { house, list };
}

/** Opens the list as `login` and taps "Finish shopping". */
async function openFinish(page: Page, login: E2eNewcomer, list: E2eShoppingList, text: Text) {
  await signInTo(page, login, `/shopping/lists/${list.listId}`);
  await hydrated(page);
  await page.getByRole("link", { name: text.finish }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}/finish`);
  await hydrated(page);
}

/** Fills the form: a new store typed in, and both amounts. */
async function fill(page: Page, text: Text, must: string, notMust: string) {
  const store = page.getByRole("combobox", { name: text.store });
  await store.fill(text.shufersal);
  await page.getByRole("option", { name: new RegExp(text.shufersal) }).click();
  await page.getByLabel(text.must, { exact: true }).fill(must);
  await page.getByLabel(text.notMust, { exact: true }).fill(notMust);
}

/** Counts the server actions the page sends from now on. */
function actionsSent(page: Page): () => number {
  let count = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) count += 1;
  });
  return () => count;
}

/** The carry-over checkbox of an item. */
const carry = (page: Page, text: Text, name: string) =>
  page.getByRole("group", { name: text.carryTitle }).getByRole("checkbox", { name, exact: true });

/** The rows of a list page, each a button named by everything on it. */
const row = (page: Page, name: string) =>
  page.getByRole("main").getByRole("button", { name: new RegExp(`^\\W*${name}`) });

function phone(browser: Browser, testInfo: TestInfo): Promise<BrowserContext> {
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

test("005 AC-2.4 the finish form asks for store and both amounts and shows category, payer and today", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  await openFinish(page, newcomer, list, text);

  await expect(page.getByRole("combobox", { name: text.store })).toBeVisible();
  await expect(page.getByLabel(text.must, { exact: true })).toBeVisible();
  await expect(page.getByLabel(text.notMust, { exact: true })).toBeVisible();
  await expect(page.getByText(text.category, { exact: true })).toBeVisible();
  await expect(page.getByText(`${text.paidBy}, ${todayShown()}`)).toBeVisible();
  // The unchecked items, all ticked to carry over.
  await expect(carry(page, text, text.tomatoes)).toBeChecked();
  await expect(carry(page, text, text.soap)).toBeChecked();
  await expect(carry(page, text, text.milk)).toHaveCount(0);

  // Nothing is sent until the store and both amounts are given: each says
  // what's missing, and the store gets the focus.
  const sent = actionsSent(page);
  await page.getByRole("button", { name: text.save }).click();
  await expect(page.getByText(text.storeRequired)).toBeVisible();
  await expect(page.getByText(text.enterAmount)).toHaveCount(2);
  await expect(page.getByRole("combobox", { name: text.store })).toBeFocused();
  // A store but no amounts: the must amount gets the focus.
  const store = page.getByRole("combobox", { name: text.store });
  await store.fill(text.shufersal);
  await page.getByRole("option", { name: new RegExp(text.shufersal) }).click();
  await page.getByRole("button", { name: text.save }).click();
  await expect(page.getByLabel(text.must, { exact: true })).toBeFocused();
  expect(sent()).toBe(0);
  expect(await isFinished(list.tripId)).toBe(false);
});

test("005 AC-2.4 a list with no category asks for one; a hidden one still works", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, text, testInfo);

  // Hidden in money settings: shown as the list's category, no choice asked.
  await setListCategory(list.listId, "hidden");
  await openFinish(page, newcomer, list, text);
  await expect(page.getByText(text.category, { exact: true })).toBeVisible();
  await expect(page.getByLabel(text.categoryPick, { exact: true })).toHaveCount(0);

  // None: a choice, required, and the expenses go there.
  await setListCategory(list.listId, "none");
  await page.reload();
  await hydrated(page);
  const picker = page.getByLabel(text.categoryPick, { exact: true });
  await expect(picker).toBeVisible();
  await fill(page, text, "15", "0");
  await page.getByRole("button", { name: text.save }).click();
  await expect(page.getByText(text.categoryRequired)).toBeVisible();
  await expect(picker).toBeFocused();
  expect(await isFinished(list.tripId)).toBe(false);
  await picker.selectOption({ index: 1 });
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);
  expect(await tripExpensesOf(list.tripId)).toHaveLength(1);
});

test("005 AC-2.5 finishing shows two expenses in money", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  await openFinish(page, newcomer, list, text);
  await fill(page, text, "412.30", "58.90");
  await page.getByRole("button", { name: text.save }).click();

  // Back on the list: its new current list, with what wasn't bought carried over.
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);
  await expect(page.getByText(text.done).first()).toBeVisible();
  await expect(row(page, text.tomatoes)).toContainText(text.carriedOver);
  await expect(row(page, text.milk)).toHaveCount(0);
  expect(await isFinished(list.tripId)).toBe(true);
  expect(await tripExpensesOf(list.tripId)).toEqual([
    expect.objectContaining({ amount: 41230, isMust: true, storeName: text.shufersal }),
    expect.objectContaining({ amount: 5890, isMust: false, storeName: text.shufersal }),
  ]);

  // Money's month shows both.
  await page.goto("/money");
  await hydrated(page);
  await expect(page.getByText("₪412.30").first()).toBeVisible();
  await expect(page.getByText("₪58.90").first()).toBeVisible();
});

test("005 AC-2.6 no cost asks to confirm and creates no expense", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  await openFinish(page, newcomer, list, text);
  await fill(page, text, "0", "0");
  await page.getByRole("button", { name: text.save }).click();

  const dialog = page.getByRole("alertdialog", { name: text.noCostTitle });
  await expect(dialog).toBeVisible();
  // Cancel: nothing is finished and the form stays as it was.
  await dialog.getByRole("button", { name: text.cancel }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel(text.must, { exact: true })).toHaveValue("0");
  expect(await isFinished(list.tripId)).toBe(false);

  await page.getByRole("button", { name: text.save }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: text.noCostConfirm }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);
  expect(await isFinished(list.tripId)).toBe(true);
  expect(await tripExpensesOf(list.tripId)).toEqual([]);
});

test("005 AC-2.7 unticked items are left off the next list", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  await openFinish(page, newcomer, list, text);
  await fill(page, text, "20", "0");
  await carry(page, text, text.soap).click();
  await expect(carry(page, text, text.soap)).not.toBeChecked();
  // One amount 0 and the other not: saved without asking (AC-2.6 asks only for both 0).
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  expect((await tripItemsOf(await currentTripOf(list.listId))).map((item) => item.name)).toEqual([
    text.tomatoes,
  ]);
  await expect(row(page, text.tomatoes)).toContainText(text.carriedOver);
  await expect(row(page, text.soap)).toHaveCount(0);
});

test("005 AC-2.7 an item added while the form is open is offered, ticked, and carried over", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { house, list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  await openFinish(page, newcomer, list, text);
  await fill(page, text, "20", "0");
  await carry(page, text, text.soap).click();

  // The other adult adds bread meanwhile: it arrives ticked; the untick stays.
  await addTripItem(house.houseId, list.tripId, { name: text.bread, group: "bakery" });
  await expect(carry(page, text, text.bread)).toBeChecked({ timeout: 15_000 });
  await expect(carry(page, text, text.soap)).not.toBeChecked();
  await expect(page.getByLabel(text.must, { exact: true })).toHaveValue("20");

  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);
  expect(
    (await tripItemsOf(await currentTripOf(list.listId))).map((item) => item.name).sort(),
  ).toEqual([text.tomatoes, text.bread].sort());
});

test("005 AC-2.8 a trip's expense says it came from a shopping trip and links to it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  await openFinish(page, newcomer, list, text);
  await fill(page, text, "35", "0");
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);

  const [expense] = await tripExpensesOf(list.tripId);
  // Not "hydrated": until T017 adds the trip page, Next keeps fetching the
  // link's missing page ahead of a tap, so the network never goes quiet.
  await page.goto(`/money/expenses/${expense!.id}`);
  // History's trip page comes in T017; the link is there already.
  await expect(page.getByRole("link", { name: text.fromTrip })).toHaveAttribute(
    "href",
    `/shopping/trips/${list.tripId}`,
  );
});

test("005 AC-2.9 the second phone is told the trip was already finished", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(90_000);
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  const otherContext = await phone(browser, testInfo);
  try {
    const other = await otherContext.newPage();
    // Both phones open the form and fill it in.
    await openFinish(page, newcomer, list, text);
    await openFinish(other, outsider, list, text);
    await fill(page, text, "100", "10");
    await fill(other, text, "100", "10");
    // The second phone hears nothing live yet (its refreshes are held), so it saves too.
    const held: Route[] = [];
    await other.route("**/*", (route) =>
      route.request().method() === "GET" && route.request().headers()["rsc"]
        ? void held.push(route)
        : route.fallback(),
    );

    await page.getByRole("button", { name: text.save }).click();
    await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);
    await other.getByRole("button", { name: text.save }).click();

    // Told so, with the focus on it and a way to the new list; one set of expenses.
    const told = other.getByRole("heading", { name: text.alreadyFinished });
    await expect(told).toBeVisible();
    await expect(told).toBeFocused();
    for (const route of held) await route.continue().catch(() => undefined);
    await other.unroute("**/*");
    await other.getByRole("link", { name: text.toNewList }).click();
    await other.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);
    expect(await tripExpensesOf(list.tripId)).toHaveLength(2);
  } finally {
    await otherContext.close();
  }
});

test("005 AC-2.9 a phone with the form open is told live when someone else finishes", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(90_000);
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  const otherContext = await phone(browser, testInfo);
  try {
    const other = await otherContext.newPage();
    await openFinish(page, newcomer, list, text);
    await openFinish(other, outsider, list, text);
    await fill(other, text, "100", "10");

    await fill(page, text, "100", "10");
    await page.getByRole("button", { name: text.save }).click();
    await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);

    // The second phone's form gives way to the message, without a tap.
    await expect(other.getByRole("heading", { name: text.alreadyFinished })).toBeVisible({
      timeout: 15_000,
    });
    await expect(other.getByRole("button", { name: text.save })).toHaveCount(0);
    expect(await tripExpensesOf(list.tripId)).toHaveLength(2);
  } finally {
    await otherContext.close();
  }
});

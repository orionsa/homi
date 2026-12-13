import type { Browser, BrowserContext, Page, Route, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addShoppingTo,
  checkedItemsOf,
  expect,
  houseOfTwo,
  test,
  tripItemsOf,
  type E2eHouse,
  type E2eNewcomer,
  type E2eShoppingList,
} from "./fixtures";
import { firstJoin, hydrated, isHebrew, signInTo } from "./helpers";

// Spec 005, T012: shopping mode (AC-2.1–2.3, AC-1.7's checking part), on
// both phone profiles and in both languages. Each test has a house of its
// own: the newcomer is its admin and the outsider its other adult.

const TEXT = {
  he: {
    shoppingMode: "מצב קנייה",
    backToList: "חזרה לרשימה",
    add: "הוספת פריט",
    inCart: /^בעגלה/,
    inCartChip: "בעגלה",
    notMust: "לא הכרחי",
    notSaved: "לא נשמר. אפשר לנסות שוב.",
    tryAgain: "לנסות שוב",
    groups: { produce: "פירות וירקות", dairy: "מוצרי חלב וביצים", other: "אחר" },
    alreadyOnList: "הפריט כבר ברשימה. אפשר לשנות כאן את הכמות.",
    close: "סגירה",
    milk: "חלב",
    eggs: "ביצים",
    eggsTyped: "בי",
    tomatoes: "עגבניות",
    chocolate: "שוקולד",
    batteries: "סוללות",
  },
  en: {
    shoppingMode: "Shopping mode",
    backToList: "Back to the list",
    add: "Add an item",
    inCart: /^In the cart/,
    inCartChip: "In the cart",
    notMust: "Not-must",
    notSaved: "Not saved. Try again.",
    tryAgain: "Try again",
    groups: { produce: "Fruit and vegetables", dairy: "Dairy and eggs", other: "Other" },
    alreadyOnList: "This is already on the list. You can change its quantity here.",
    close: "Close",
    milk: "Milk",
    eggs: "Eggs",
    eggsTyped: "Eg",
    tomatoes: "Tomatoes",
    chocolate: "Chocolate",
    batteries: "Batteries",
  },
};

type Text = (typeof TEXT)["en"];

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** A house of its own whose Supermarket list has milk and tomatoes, and not-must chocolate in the cart. */
async function shoppingHouse(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  text: Text,
  testInfo: TestInfo,
): Promise<{ house: E2eHouse; list: E2eShoppingList }> {
  const house = await houseOfTwo("Shopping mode house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId, {
    regulars: [{ name: text.eggs, group: "dairy", quantity: "12" }],
    items: [
      { name: text.milk, group: "dairy" },
      { name: text.tomatoes, group: "produce" },
      { name: text.chocolate, group: "other", notMust: true, checkedBy: house.adultId },
    ],
  });
  return { house, list };
}

/**
 * Opens shopping mode as `login`, straight from its address, and waits until
 * its live updates are on and the refresh that joining brings is done, so a
 * later change can only reach it live.
 */
async function openShop(page: Page, login: E2eNewcomer, house: E2eHouse, list: E2eShoppingList) {
  const joined = firstJoin(page, house.houseId);
  await signInTo(page, login, `/shopping/lists/${list.listId}/shop`);
  await hydrated(page);
  expect(await joined).toBe("ok");
  await page.waitForLoadState("networkidle");
}

const group = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const cart = (page: Page, text: Text) => page.getByRole("region", { name: text.inCart });
const box = (scope: Page | ReturnType<Page["locator"]>, name: string) =>
  scope.getByRole("checkbox", { name, exact: true });

/** A phone of its own (a new browser context), with the project's device and language. */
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

/** Holds every server action the page sends until released: what shows before the server answers. */
async function holdActions(page: Page): Promise<() => Promise<void>> {
  const held: Route[] = [];
  const handler = async (route: Route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      held.push(route);
    } else {
      await route.fallback();
    }
  };
  await page.route("**/*", handler);
  return async () => {
    for (const route of held.splice(0)) await route.continue();
    await page.unroute("**/*", handler);
  };
}

/** Makes every server action the page sends fail, as if the connection dropped (AC-1.7). */
async function failActions(page: Page): Promise<() => Promise<void>> {
  const handler = async (route: Route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      await route.abort("internetdisconnected");
    } else {
      await route.fallback();
    }
  };
  await page.route("**/*", handler);
  return () => page.unroute("**/*", handler);
}

test("005 AC-2.1 shopping mode shows large checkboxes by group with not-must marked", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  // Into shopping mode from the list.
  await signInTo(page, newcomer, `/shopping/lists/${list.listId}`);
  await hydrated(page);
  await page.getByRole("link", { name: text.shoppingMode }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}/shop`);
  await hydrated(page);

  // Groups in AC-3.3's order (fruit and vegetables before dairy), then the cart.
  const headings = await page
    .getByRole("main")
    .getByRole("heading", { level: 2 })
    .allTextContents();
  expect(headings.slice(0, 2)).toEqual([text.groups.produce, text.groups.dairy]);
  expect(headings[2]).toMatch(text.inCart);
  await expect(box(group(page, text.groups.produce), text.tomatoes)).not.toBeChecked();
  await expect(box(group(page, text.groups.dairy), text.milk)).not.toBeChecked();
  // The cart holds what's checked, marked not-must.
  await expect(box(cart(page, text), text.chocolate)).toBeChecked();
  await expect(cart(page, text).getByText(text.notMust)).toBeVisible();

  // Large checkboxes: at least 44 by 44.
  for (const name of [text.milk, text.tomatoes, text.chocolate]) {
    const size = await box(page, name).boundingBox();
    expect(size!.width).toBeGreaterThanOrEqual(44);
    expect(size!.height).toBeGreaterThanOrEqual(44);
  }

  // And back to the list, where what's in the cart says so (AC-1.6).
  await page.getByRole("link", { name: text.backToList }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);
  const row = (name: string) =>
    page.getByRole("main").getByRole("button", { name: new RegExp(`^\\W*${name}`) });
  await expect(row(text.chocolate)).toContainText(text.inCartChip);
  await expect(row(text.milk)).not.toContainText(text.inCartChip);
});

test("005 AC-2.2 a checked item moves into the cart and back, and the other phone sees it", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(90_000);
  const text = TEXT[languageOf(testInfo)];
  const { house, list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  const otherContext = await phone(browser, testInfo);
  try {
    const other = await otherContext.newPage();
    await openShop(page, newcomer, house, list);
    await openShop(other, outsider, house, list);

    // Checked on phone 1: in the cart at once, before the server has answered.
    const release = await holdActions(page);
    await box(page, text.milk).click();
    await expect(box(cart(page, text), text.milk)).toBeChecked();
    await expect(group(page, text.groups.dairy)).toHaveCount(0);
    expect((await checkedItemsOf(list.tripId)).map((item) => item.name)).toEqual([text.chocolate]);
    // Once answered: saved with who checked it, and it stays in the cart.
    await release();
    await expect(box(cart(page, text), text.milk)).toBeChecked();
    await expect
      .poll(() => checkedItemsOf(list.tripId))
      .toContainEqual({ name: text.milk, checkedBy: house.adminId });
    // Phone 2 sees it in its cart without refreshing.
    await expect(box(cart(other, text), text.milk)).toBeChecked({ timeout: 10_000 });

    // Unchecked on phone 2: back in its group on both phones.
    await box(other, text.milk).click();
    await expect(box(group(other, text.groups.dairy), text.milk)).not.toBeChecked();
    await expect(box(group(page, text.groups.dairy), text.milk)).not.toBeChecked({
      timeout: 10_000,
    });
    await expect
      .poll(async () => (await checkedItemsOf(list.tripId)).map((item) => item.name))
      .toEqual([text.chocolate]);
  } finally {
    await otherContext.close();
  }
});

test("005 AC-2.3 an item can be added in shopping mode", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { house, list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  await openShop(page, newcomer, house, list);

  const field = page.getByRole("combobox", { name: text.add });
  // A typed name (AC-1.3): under Other.
  await field.fill(text.batteries);
  await field.press("Enter");
  await expect(box(group(page, text.groups.other), text.batteries)).not.toBeChecked();
  // A suggestion (AC-1.2): one tap, with its quantity.
  await field.pressSequentially(text.eggsTyped);
  await page.getByRole("option", { name: text.eggs, exact: true }).click();
  await expect(box(group(page, text.groups.dairy), text.eggs)).not.toBeChecked();
  // A name already there (AC-1.8): its sheet opens.
  await field.fill(text.milk);
  await field.press("Enter");
  const sheet = page.getByRole("dialog", { name: new RegExp(text.milk) });
  await expect(sheet.getByText(text.alreadyOnList)).toBeVisible();
  await sheet.getByRole("button", { name: text.close }).first().click();

  // Still in shopping mode, and saved.
  expect(new URL(page.url()).pathname).toBe(`/shopping/lists/${list.listId}/shop`);
  await expect
    .poll(async () => (await tripItemsOf(list.tripId)).map((item) => item.name).sort())
    .toEqual([text.batteries, text.chocolate, text.eggs, text.milk, text.tomatoes].sort());
  expect((await tripItemsOf(list.tripId)).find((item) => item.name === text.eggs)?.quantity).toBe(
    "12",
  );
});

test("005 AC-2.1 the keyboard focus follows a tick to the next item, then to the cart", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { house, list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  await openShop(page, newcomer, house, list);
  // To buy: tomatoes, then milk. Milk is the last, so the focus goes back to tomatoes.
  await box(page, text.milk).focus();
  await page.keyboard.press("Space");
  await expect(box(cart(page, text), text.milk)).toBeChecked();
  await expect(box(page, text.tomatoes)).toBeFocused();
  // Nothing left to buy: the focus goes to the cart, whose count is announced.
  await page.keyboard.press("Space");
  await expect(box(cart(page, text), text.tomatoes)).toBeChecked();
  await expect(page.locator("#shop-cart-place")).toBeFocused();
  await expect(page.locator("#shop-cart-place")).toHaveAttribute("aria-live", "polite");
});

test("005 AC-1.7 a check that fails is undone and says so", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { house, list } = await shoppingHouse(newcomer, outsider, text, testInfo);
  await openShop(page, newcomer, house, list);
  const notSaved = page.locator("li").filter({ hasText: text.notSaved });

  const allowActions = await failActions(page);
  await box(page, text.milk).click();
  // The tick goes back: milk stays in its group, unchecked, and nothing is saved.
  await expect(notSaved).toHaveCount(1);
  await expect(box(group(page, text.groups.dairy), text.milk)).not.toBeChecked();
  expect((await checkedItemsOf(list.tripId)).map((item) => item.name)).toEqual([text.chocolate]);

  // "Try again" once the connection is back saves it.
  await allowActions();
  await notSaved.getByText(text.tryAgain, { exact: true }).click();
  await expect(box(cart(page, text), text.milk)).toBeChecked();
  await expect
    .poll(async () => (await checkedItemsOf(list.tripId)).map((item) => item.name).sort())
    .toEqual([text.chocolate, text.milk].sort());
});

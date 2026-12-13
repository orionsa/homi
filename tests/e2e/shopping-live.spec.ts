import type { Browser, BrowserContext, Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addShoppingTo,
  createNewcomer,
  expect,
  houseOfTwo,
  removeNewcomer,
  test,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 005, T009 (AC-1.6): a change on one phone shows on another phone of
// the house without refreshing, through the house's private Realtime channel
// (research R2). Two browser contexts are the two phones; a third, in another
// house, must see nothing change.

/** SC-002: a change shows on the other phone within 3 seconds. */
const SHOWS_WITHIN = 3_000;

const TEXT = {
  he: {
    add: "הוספת פריט",
    quantity: "כמות",
    save: "שמירה",
    remove: "הסרה מהרשימה",
    milk: "חלב",
    bread: "לחם",
    other: "אחר",
  },
  en: {
    add: "Add an item",
    quantity: "Quantity",
    save: "Save",
    remove: "Remove from the list",
    milk: "Milk",
    bread: "Bread",
    other: "Other",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/**
 * Resolves with the answer to the page's first join of the house's channel:
 * "ok", or "error" when it was refused (for example, sent before the sign-in
 * token reached Realtime).
 */
function firstJoin(page: Page, houseId: string): Promise<string> {
  return new Promise((resolve) => {
    page.on("websocket", (socket) => {
      socket.on("framereceived", ({ payload }) => {
        const text = typeof payload === "string" ? payload : payload.toString();
        if (!text.includes(`"realtime:shopping:${houseId}"`) || !text.includes('"phx_reply"')) {
          return;
        }
        const status = /"status":"(\w+)"/.exec(text)?.[1];
        if (status) resolve(status);
      });
    });
  });
}

/** Counts the screen's refreshes: each fetches the page's server data again. */
function countRefreshes(page: Page): { count: () => number } {
  let refreshes = 0;
  page.on("request", (request) => {
    const headers = request.headers();
    // A link fetched ahead of a tap isn't a refresh.
    if (headers["rsc"] === "1" && !headers["next-router-prefetch"]) refreshes += 1;
  });
  return { count: () => refreshes };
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

/** Opens a list as `login`, and waits until its live updates are on. */
async function openLive(
  page: Page,
  login: { email: string; password: string },
  houseId: string,
  listId: string,
) {
  const joined = firstJoin(page, houseId);
  await signInTo(page, login, `/shopping/lists/${listId}`);
  await hydrated(page);
  // Joined at the first try, with the member's sign-in.
  expect(await joined).toBe("ok");
}

const row = (page: Page, name: string) =>
  page.getByRole("main").getByRole("button", { name: new RegExp(`^\\W*${name}`) });

test("005 AC-1.6 an item added on one phone shows on the other without refreshing", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(90_000);
  const language = languageOf(testInfo);
  const text = TEXT[language];
  const house = await houseOfTwo("Live house", newcomer, outsider, language);
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId, {
    items: [{ name: text.bread, group: "bakery" }],
  });

  // Another house, with its own list open, on a third phone.
  const otherAdmin = await createNewcomer(true);
  const otherAdult = await createNewcomer(false);
  const secondContext = await phone(browser, testInfo);
  const otherContext = await phone(browser, testInfo);
  try {
    const other = await houseOfTwo("Other house", otherAdmin, otherAdult, language);
    await addDefaultCategories(other.houseId);
    const otherList = await addShoppingTo(other.houseId);

    // Phone 1: the admin. Phone 2: the adult of the same house.
    const second = await secondContext.newPage();
    const outside = await otherContext.newPage();
    await openLive(page, newcomer, house.houseId, list.listId);
    await openLive(second, outsider, house.houseId, list.listId);
    await openLive(outside, otherAdmin, other.houseId, otherList.listId);
    const outsideRefreshes = countRefreshes(outside);
    const secondRefreshes = countRefreshes(second);

    // Adding.
    await page.getByRole("combobox", { name: text.add }).fill(text.milk);
    await page.getByRole("combobox", { name: text.add }).press("Enter");
    await expect(row(second, text.milk)).toBeVisible({ timeout: SHOWS_WITHIN });

    // Changing.
    await row(page, text.milk).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel(text.quantity).fill("3");
    await sheet.getByRole("button", { name: text.save }).click();
    await expect(sheet).toBeHidden();
    await expect(row(second, text.milk)).toContainText("3", { timeout: SHOWS_WITHIN });

    // Removing.
    await row(page, text.bread).click();
    await sheet.getByRole("button", { name: text.remove }).click();
    await expect(row(second, text.bread)).toHaveCount(0, { timeout: SHOWS_WITHIN });

    // And the other way round: phone 2 adds, phone 1 sees it.
    await second.getByRole("combobox", { name: text.add }).fill(text.bread);
    await second.getByRole("combobox", { name: text.add }).press("Enter");
    await expect(row(page, text.bread)).toBeVisible({ timeout: SHOWS_WITHIN });

    // The other house's phone, on its own house's channel, never refreshed
    // while phone 2's did. (That nobody outside House A may even join House A's
    // channel is proved in tests/integration/realtime.test.ts, AC-8.2.)
    await outside.waitForTimeout(SHOWS_WITHIN);
    expect(secondRefreshes.count()).toBeGreaterThan(0);
    expect(outsideRefreshes.count()).toBe(0);
    await expect(outside.getByRole("main")).not.toContainText(text.milk);
  } finally {
    await secondContext.close();
    await otherContext.close();
    await removeNewcomer(otherAdmin);
    await removeNewcomer(otherAdult);
  }
});

test("005 AC-1.6 Shopping's counts and a list reached by tapping follow changes on another phone", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  const language = languageOf(testInfo);
  const text = TEXT[language];
  const house = await houseOfTwo("Live counts house", newcomer, outsider, language);
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId);
  const secondContext = await phone(browser, testInfo);
  try {
    // Phone 2 shows Shopping; phone 1 adds to the Supermarket list.
    const second = await secondContext.newPage();
    const joined = firstJoin(second, house.houseId);
    await signInTo(second, outsider, "/shopping");
    await hydrated(second);
    expect(await joined).toBe("ok");
    const card = second.getByRole("main").getByRole("listitem").first();
    await expect(card).toContainText(language === "he" ? "אין פריטים" : "No items");

    await openLive(page, newcomer, house.houseId, list.listId);
    await page.getByRole("combobox", { name: text.add }).fill(text.milk);
    await page.getByRole("combobox", { name: text.add }).press("Enter");
    await expect(row(page, text.milk)).toBeVisible();
    await expect(card).toContainText(language === "he" ? "פריט אחד" : "1 item", {
      timeout: SHOWS_WITHIN,
    });

    // Phone 2 taps into the list (no page load): changes still arrive there.
    await card.getByRole("button").click();
    await second.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);
    await expect(row(second, text.milk)).toBeVisible();
    await second.waitForTimeout(1_000);
    await page.getByRole("combobox", { name: text.add }).fill(text.bread);
    await page.getByRole("combobox", { name: text.add }).press("Enter");
    await expect(row(second, text.bread)).toBeVisible({ timeout: SHOWS_WITHIN });
    // And back on Shopping by tapping Back, the count follows again.
    await second.getByRole("link", { name: language === "he" ? "חזרה" : "Back" }).click();
    await second.waitForURL((url) => url.pathname === "/shopping");
    await page.getByRole("combobox", { name: text.add }).fill(text.other);
    await page.getByRole("combobox", { name: text.add }).press("Enter");
    await expect(second.getByRole("main").getByRole("listitem").first()).toContainText(
      language === "he" ? "3 פריטים" : "3 items",
      { timeout: SHOWS_WITHIN },
    );
  } finally {
    await secondContext.close();
  }
});

test("005 AC-1.6 a phone that was offline catches up when it's back online", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(60_000);
  const language = languageOf(testInfo);
  const text = TEXT[language];
  const house = await houseOfTwo("Offline house", newcomer, outsider, language);
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId);
  const secondContext = await phone(browser, testInfo);
  try {
    const second = await secondContext.newPage();
    await openLive(page, newcomer, house.houseId, list.listId);
    await openLive(second, outsider, house.houseId, list.listId);

    // Phone 2 loses its connection; phone 1 adds meanwhile.
    await secondContext.setOffline(true);
    await page.getByRole("combobox", { name: text.add }).fill(text.milk);
    await page.getByRole("combobox", { name: text.add }).press("Enter");
    await expect(row(page, text.milk)).toBeVisible();
    await second.waitForTimeout(1_000);
    await expect(row(second, text.milk)).toHaveCount(0);

    // Still the list, not the browser's "no internet" page.
    await expect(second.getByRole("combobox", { name: text.add })).toBeVisible();
    // Back online: it refreshes by itself.
    await secondContext.setOffline(false);
    await expect(row(second, text.milk)).toBeVisible({ timeout: SHOWS_WITHIN });
  } finally {
    await secondContext.close();
  }
});

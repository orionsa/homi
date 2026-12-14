import type { Browser, BrowserContext, Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addFinishedTrip,
  addShoppingTo,
  expect,
  houseOfTwo,
  test,
  type E2eNewcomer,
} from "./fixtures";
import { firstJoin, hydrated, isHebrew, signInTo } from "./helpers";

// Spec 005, T018: "I'm going shopping" (AC-6.1, AC-6.2), with two phones,
// on both phone profiles and in both languages.

/** SC-002: a change shows on the other phone within 3 seconds. */
const SHOWS_WITHIN = 3_000;

const TEXT = {
  he: {
    go: "אני יוצא/ת לקניות",
    cancel: "בעצם לא יוצא/ת",
    me: "את/ה בדרך לקניות",
    other: (name: string) => new RegExp(`${named(name)} בדרך לקניות`),
    otherTo: (name: string, list: string) =>
      new RegExp(`${named(name)} בדרך לקניות: ${named(list)}`),
    supermarket: "סופרמרקט",
    milk: "חלב",
  },
  en: {
    go: "I'm going shopping",
    cancel: "Not going after all",
    me: "You're going shopping",
    other: (name: string) => new RegExp(`${named(name)} is going shopping`),
    otherTo: (name: string, list: string) =>
      new RegExp(`${named(name)} is going shopping: ${named(list)}`),
    supermarket: "Supermarket",
    milk: "Milk",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const first = (name: string) => name.trim().split(/\s+/)[0]!;

/** Typed names on screen sit inside direction marks (isolate): matched with or without them. */
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const named = (name: string) => `\u2068?${escape(name)}\u2069?`;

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

/** Opens `path` as `login` and waits until its live updates are on. */
async function openLive(page: Page, login: E2eNewcomer, houseId: string, path: string) {
  const joined = firstJoin(page, houseId);
  await signInTo(page, login, path);
  await hydrated(page);
  expect(await joined).toBe("ok");
}

const main = (page: Page) => page.getByRole("main");

test("005 AC-6.1 others see who is going shopping, live, until finished or cancelled", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(90_000);
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Going house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId);
  const secondContext = await phone(browser, testInfo);
  try {
    // Phone 2, the adult, waits on the home screen and on Shopping.
    const home = await secondContext.newPage();
    await openLive(home, outsider, house.houseId, "/");
    // A second tab of the same phone, already signed in.
    const shopping = await secondContext.newPage();
    const joined = firstJoin(shopping, house.houseId);
    await shopping.goto("/shopping");
    await hydrated(shopping);
    expect(await joined).toBe("ok");
    // A third tab on the list itself, still offering "I'm going shopping".
    const onList = await secondContext.newPage();
    const listJoined = firstJoin(onList, house.houseId);
    await onList.goto(`/shopping/lists/${list.listId}`);
    await hydrated(onList);
    expect(await listJoined).toBe("ok");
    await expect(onList.getByRole("button", { name: text.go })).toBeVisible();
    await openLive(page, newcomer, house.houseId, `/shopping/lists/${list.listId}`);

    await page.getByRole("button", { name: text.go }).click();
    const sign = text.otherTo(first(house.adminName), text.supermarket);
    await expect(main(home).getByText(sign)).toBeVisible({ timeout: SHOWS_WITHIN });
    await expect(main(shopping).getByText(text.other(first(house.adminName)))).toBeVisible({
      timeout: SHOWS_WITHIN,
    });
    // On the open list, the sign replaces the button, live.
    await expect(main(onList).getByText(text.other(first(house.adminName)))).toBeVisible({
      timeout: SHOWS_WITHIN,
    });
    await expect(onList.getByRole("button", { name: text.go })).toHaveCount(0);

    // "Not going after all": gone at once.
    await page.getByRole("button", { name: text.cancel }).click();
    await expect(main(home).getByText(sign)).toHaveCount(0, { timeout: SHOWS_WITHIN });
    await expect(page.getByRole("button", { name: text.go })).toBeVisible();

    // Going again, then the trip is finished (on another phone): gone too.
    // The fixture writes the finished trip as finishTrip does (going cleared);
    // that finishTrip itself clears it is in tests/integration/shopping-going.test.ts.
    await page.getByRole("button", { name: text.go }).click();
    await expect(main(home).getByText(sign)).toBeVisible({ timeout: SHOWS_WITHIN });
    await addFinishedTrip(house.houseId, list.listId, {
      finishedBy: house.adultId,
      storeName: "Shufersal",
      must: 1000,
      notMust: 0,
      finishedAt: new Date(),
      items: [{ name: text.milk, group: "dairy", bought: true }],
    });
    await expect(main(home).getByText(sign)).toHaveCount(0, { timeout: SHOWS_WITHIN });
  } finally {
    await secondContext.close();
  }
});

test("005 AC-6.2 the shopper never sees their own going as news", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Own going house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId);
  await signInTo(page, newcomer, `/shopping/lists/${list.listId}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.go }).click();
  await expect(main(page).getByText(text.me)).toBeVisible();

  for (const path of ["/shopping", "/"]) {
    await page.goto(path);
    await hydrated(page);
    await expect(main(page).getByText(text.me).first()).toBeVisible();
    await expect(main(page).getByText(text.other(first(house.adminName)))).toHaveCount(0);
  }
  // On the home screen they can say they aren't going after all.
  await page.getByRole("button", { name: text.cancel }).click();
  await expect(main(page).getByText(text.me)).toHaveCount(0);
});

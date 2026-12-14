import type { Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addFinishedTrip,
  addQuickListTo,
  addShoppingTo,
  expect,
  houseOfTwo,
  test,
  type E2eHouse,
  type E2eNewcomer,
  type E2eShoppingList,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 005, T017: shopping history and a trip's page (AC-5.1–5.4), on both
// phone profiles and in both languages. Each test has a house of its own.

const TEXT = {
  he: {
    history: "היסטוריה",
    trips: "קניות שהסתיימו",
    filter: "רשימה",
    supermarket: "סופרמרקט",
    pharmacy: "בית מרקחת",
    party: "יום הולדת",
    allLists: "כל הרשימות",
    bought: "נקנו",
    notBought: "לא נקנו",
    must: "הכרחי",
    notMust: "לא הכרחי",
    changed: "שונה בכספים",
    inMoney: "בכספים",
    total: "סה״כ",
    show: "הצגה",
    changedFrom: "שונה בכספים (היה ₪412.30)",
    deleted: "נמחק בכספים",
    notMustDeleted: "לא הכרחי: נמחק בכספים",
    expense: "הוצאה",
    amount: "סכום",
    save: "שמירה",
    deleteExpense: "מחיקת ההוצאה",
    shufersal: "שופרסל",
    superPharm: "סופר־פארם",
    milk: "חלב",
    bread: "לחם",
    eggs: "ביצים",
    plasters: "פלסטרים",
    candles: "נרות",
  },
  en: {
    history: "History",
    trips: "Finished trips",
    filter: "List",
    supermarket: "Supermarket",
    pharmacy: "Pharmacy",
    party: "Birthday",
    allLists: "All lists",
    bought: "Bought",
    notBought: "Not bought",
    must: "Must",
    notMust: "Not-must",
    changed: "Changed in money",
    inMoney: "In money",
    total: "Total",
    show: "Show",
    changedFrom: "Changed in money (was ₪412.30)",
    deleted: "Deleted in money",
    notMustDeleted: "Not-must: deleted in money",
    expense: "Expense",
    amount: "Amount",
    save: "Save",
    deleteExpense: "Delete expense",
    shufersal: "Shufersal",
    superPharm: "Super-Pharm",
    milk: "Milk",
    bread: "Bread",
    eggs: "Eggs",
    plasters: "Plasters",
    candles: "Candles",
  },
};

type Text = (typeof TEXT)["en"];

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

/** A day as the screens show it: "13/12/2026", in Israel. */
const shown = (date: Date) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);

type Trips = {
  house: E2eHouse;
  supermarket: E2eShoppingList;
  older: Awaited<ReturnType<typeof addFinishedTrip>>;
  newer: Awaited<ReturnType<typeof addFinishedTrip>>;
  pharmacy: Awaited<ReturnType<typeof addFinishedTrip>>;
  quick: Awaited<ReturnType<typeof addFinishedTrip>>;
  partyListId: string;
};

/**
 * A house with four finished trips: two of Supermarket (3 days ago by the
 * admin, yesterday by the adult), one of Pharmacy (2 days ago) and one of a
 * quick list (today).
 */
async function houseWithTrips(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  text: Text,
  testInfo: TestInfo,
): Promise<Trips> {
  const house = await houseOfTwo("History house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const supermarket = await addShoppingTo(house.houseId, { otherLists: [text.pharmacy] });
  const older = await addFinishedTrip(house.houseId, supermarket.listId, {
    finishedBy: house.adminId,
    storeName: text.shufersal,
    must: 10000,
    notMust: 0,
    finishedAt: daysAgo(3),
    items: [{ name: text.milk, group: "dairy", bought: true }],
  });
  const newer = await addFinishedTrip(house.houseId, supermarket.listId, {
    finishedBy: house.adultId,
    storeName: text.shufersal,
    must: 41230,
    notMust: 5890,
    finishedAt: daysAgo(1),
    items: [
      { name: text.bread, group: "bakery", bought: true },
      { name: text.eggs, group: "dairy", bought: false },
    ],
  });
  const pharmacy = await addFinishedTrip(house.houseId, supermarket.others[0]!.listId, {
    finishedBy: house.adminId,
    storeName: text.superPharm,
    must: 3000,
    notMust: 0,
    finishedAt: daysAgo(2),
    items: [{ name: text.plasters, group: "personal_care", bought: true }],
  });
  const party = await addQuickListTo(house.houseId, { name: text.party });
  const quick = await addFinishedTrip(house.houseId, party.listId, {
    finishedBy: house.adminId,
    storeName: text.shufersal,
    must: 2000,
    notMust: 500,
    finishedAt: new Date(),
    items: [{ name: text.candles, group: "other", bought: true }],
  });
  return { house, supermarket, older, newer, pharmacy, quick, partyListId: party.listId };
}

/** History's rows, as text, in order. */
async function rows(page: Page, text: Text): Promise<string[]> {
  return (
    await page.getByRole("list", { name: text.trips }).getByRole("listitem").allInnerTexts()
  ).map((row) => row.replace(/\s+/g, " "));
}

test("005 AC-5.1 history lists trips newest first with store, shopper and amounts", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { house, supermarket } = await houseWithTrips(newcomer, outsider, text, testInfo);
  // From the Supermarket list: its own trips.
  await signInTo(page, newcomer, `/shopping/lists/${supermarket.listId}`);
  await hydrated(page);
  await page.getByRole("link", { name: text.history }).click();
  await page.waitForURL((url) => url.pathname === "/shopping/history");
  await hydrated(page);
  const shownRows = await rows(page, text);
  expect(shownRows).toHaveLength(2);
  // Newest first: yesterday's, by the adult, then the older one.
  expect(shownRows[0]).toContain(shown(daysAgo(1)));
  expect(shownRows[0]).toContain(text.shufersal);
  expect(shownRows[0]).toContain(house.adultName);
  expect(shownRows[0]).toContain("₪412.30");
  expect(shownRows[0]).toContain("₪58.90");
  expect(shownRows[0]).toContain("₪471.20");
  expect(shownRows[1]).toContain(shown(daysAgo(3)));
  expect(shownRows[1]).toContain(house.adminName);
  expect(shownRows[1]).toContain("₪100.00");
});

test("005 AC-5.2 a trip shows bought and not-bought items and links to its expenses", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { newer } = await houseWithTrips(newcomer, outsider, text, testInfo);
  await signInTo(page, newcomer, "/shopping/history");
  await hydrated(page);
  await page.getByRole("link", { name: new RegExp(shown(daysAgo(1))) }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/trips/${newer.tripId}`);
  await hydrated(page);

  const bought = page.getByRole("region", { name: text.bought, exact: true });
  const notBought = page.getByRole("region", { name: text.notBought, exact: true });
  await expect(bought).toContainText(text.bread);
  await expect(bought).not.toContainText(text.eggs);
  await expect(notBought).toContainText(text.eggs);

  // Each amount links to its expense in money.
  await expect(page.getByRole("link", { name: new RegExp(text.notMust) })).toHaveAttribute(
    "href",
    `/money/expenses/${newer.notMustExpenseId}`,
  );
  const mustLink = page.locator(`a[href="/money/expenses/${newer.mustExpenseId}"]`);
  await expect(mustLink).toContainText(text.must);
  await mustLink.click();
  await page.waitForURL((url) => url.pathname === `/money/expenses/${newer.mustExpenseId}`);
  await expect(page.getByLabel(text.amount)).toHaveValue("412.30");
});

test("005 AC-5.3 a trip shows its expense's new amount, or that it was deleted, after a change in money", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { newer } = await houseWithTrips(newcomer, outsider, text, testInfo);
  // In money: the must expense changed, the not-must one deleted.
  await signInTo(page, newcomer, `/money/expenses/${newer.mustExpenseId}`);
  await hydrated(page);
  await page.getByLabel(text.amount).fill("400");
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/money");
  await page.goto(`/money/expenses/${newer.notMustExpenseId}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.deleteExpense }).click();
  await page.waitForURL((url) => url.pathname === "/money");

  await page.goto(`/shopping/trips/${newer.tripId}`);
  await hydrated(page);
  await expect(page.getByText(text.changedFrom)).toBeVisible();
  await expect(page.locator(`a[href="/money/expenses/${newer.mustExpenseId}"]`)).toContainText(
    "₪400.00",
  );
  await expect(page.getByText(text.deleted, { exact: true })).toBeVisible();
  // The total counts what's in money now: ₪400.00 (not ₪458.90 with the deleted one).
  const total = page
    .getByRole("region", { name: text.inMoney })
    .getByText(text.total, { exact: true })
    .locator("..");
  await expect(total).toContainText("₪400.00");
  await expect(total).not.toContainText("₪458.90");

  // History says the same.
  await page.goto("/shopping/history");
  await hydrated(page);
  const row = (await rows(page, text)).find((each) => each.includes(shown(daysAgo(1))))!;
  expect(row).toContain(text.changed);
  expect(row).toContain(text.notMustDeleted);
  expect(row).toContain("₪400.00");
  expect(row).not.toContain("₪458.90");
  expect(row).not.toContain("₪471.20");
});

test("005 AC-5.4 history shows every list's trips and filters by list", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { supermarket, partyListId } = await houseWithTrips(newcomer, outsider, text, testInfo);
  await signInTo(page, newcomer, "/shopping");
  await hydrated(page);
  await page.getByRole("link", { name: text.history }).click();
  await page.waitForURL((url) => url.pathname === "/shopping/history");
  await hydrated(page);
  // Every list's trips, the quick list included, newest first.
  const all = await rows(page, text);
  expect(all).toHaveLength(4);
  expect(all[0]).toContain(text.party);
  expect(all[1]).toContain(text.supermarket);
  expect(all[2]).toContain(text.pharmacy);
  expect(all[3]).toContain(text.supermarket);

  // Every list is offered, the finished quick list too, and there's no "Show" button.
  const filter = page.getByLabel(text.filter, { exact: true });
  await expect(filter.getByRole("option")).toHaveText([
    text.allLists,
    text.supermarket,
    text.pharmacy,
    text.party,
  ]);
  await expect(page.getByRole("button", { name: text.show, exact: true })).toHaveCount(0);

  // Choosing a list shows its trips straight away.
  await filter.selectOption({ label: text.pharmacy });
  await page.waitForURL((url) => url.searchParams.get("list") === supermarket.others[0]!.listId);
  await expect.poll(async () => (await rows(page, text)).length).toBe(1);
  expect((await rows(page, text))[0]).toContain(text.superPharm);

  await page.getByLabel(text.filter, { exact: true }).selectOption({ label: text.party });
  await page.waitForURL((url) => url.searchParams.get("list") === partyListId);
  await expect.poll(async () => (await rows(page, text)).length).toBe(1);
  expect((await rows(page, text))[0]).toContain(text.party);
});

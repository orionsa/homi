import type { Page, Route, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addShoppingTo,
  addTripItem,
  checkedItemsOf,
  expect,
  houseOfTwo,
  test,
} from "../fixtures";
import { designOf, hydrated, isHebrew, signInTo } from "../helpers";

// Spec 012, T008: a shopping list and shopping mode in the new look, with the
// list's summary card. What the lists do is spec 005's tests
// (tests/e2e/shopping-*.spec.ts), which run in both designs.

const TEXT = {
  he: {
    onList: "ברשימה",
    inCart: "בעגלה",
    of: (n: number) => `מתוך ${n}`,
    noItems: "אין פריטים",
    nothingYet: "הרשימה עדיין ריקה",
    going: (name: string) => `${name} בדרך לקניות`,
    notSaved: "לא נשמר. אפשר לנסות שוב.",
  },
  en: {
    onList: "On the list",
    inCart: "In the cart",
    of: (n: number) => `of ${n}`,
    noItems: "No items",
    nothingYet: "Nothing on the list yet",
    going: (name: string) => `${name} is going shopping`,
    notSaved: "Not saved. Try again.",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const inLook = (testInfo: TestInfo) => designOf(testInfo) === "look";
const card = (page: Page) => page.getByTestId("summary-card");
const value = (page: Page) => page.getByTestId("summary-value");
const inCartOf = async (tripId: string) => (await checkedItemsOf(tripId)).map((item) => item.name);
const plain = (text: string | null) => (text ?? "").replace(/[\u2066-\u2069]/g, "");

test("012 AC-3.1 a list opens with how many items it has", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("List card house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId, {
    items: [
      { name: "Milk", group: "dairy" },
      { name: "Bread", group: "other" },
      { name: "Soap", group: "other", checkedBy: house.adultId },
    ],
    goingBy: house.adminId,
  });
  await signInTo(page, outsider, `/shopping/lists/${list.listId}`);
  await hydrated(page);
  const going = text.going(house.adminName.split(" ")[0]!);
  if (!inLook(testInfo)) {
    await expect(card(page)).toHaveCount(0);
    expect(plain(await page.getByRole("main").textContent())).toContain(going);
    return;
  }
  await expect(card(page)).toContainText(text.onList);
  // The ones in the cart count too, as the line it replaces did.
  await expect(value(page)).toHaveText("3");
  expect(plain(await card(page).textContent())).toContain(going);
  // One more, added elsewhere, shows once the list is drawn again.
  await addTripItem(house.houseId, list.tripId, { name: "Eggs", group: "dairy" });
  await page.reload();
  await expect(value(page)).toHaveText("4");
});

test("012 AC-3.6 an empty list has no card, only the usual message", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Empty list house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId, { items: [], goingBy: house.adminId });
  await signInTo(page, outsider, `/shopping/lists/${list.listId}`);
  await hydrated(page);
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByText(text.nothingYet)).toBeVisible();
  // Without a card, who is going still shows.
  const main = page.getByRole("main");
  expect(plain(await main.textContent())).toContain(text.going(house.adminName.split(" ")[0]!));
  await page.goto(`/shopping/lists/${list.listId}/shop`);
  await expect(page.getByText(text.nothingYet)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test("012 AC-3.2 ticking an item moves the count at once, and back if it isn't saved", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.skip(!inLook(testInfo), "Today's design has no summary card.");
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Cart card house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId, {
    items: [
      { name: "Milk", group: "dairy" },
      { name: "Bread", group: "other" },
      { name: "Soap", group: "other", checkedBy: house.adultId },
    ],
  });
  await signInTo(page, outsider, `/shopping/lists/${list.listId}/shop`);
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  const filled = card(page).locator('[data-bar="filled"]');
  await expect(card(page)).toContainText(text.inCart);
  await expect(card(page)).toContainText(text.of(3));
  await expect(value(page)).toContainText("1");
  await expect(filled).toHaveCount(1);

  // The answer is held: the count moves before it.
  let held: Route | undefined;
  const isAction = (route: Route) =>
    route.request().method() === "POST" && !!route.request().headers()["next-action"];
  const hold = async (route: Route) => {
    if (isAction(route)) held = route;
    else await route.fallback();
  };
  await page.route("**/*", hold);
  await page.getByRole("checkbox", { name: "Milk", exact: true }).click();
  await expect(filled).toHaveCount(2);
  await expect(value(page)).toContainText("2");
  await expect.poll(() => held !== undefined).toBe(true);
  expect(await inCartOf(list.tripId)).toEqual(["Soap"]);
  // Not saved: back to what it was, with the usual message.
  await held!.abort("internetdisconnected");
  await expect(page.getByText(text.notSaved, { exact: true })).toBeVisible();
  await expect(filled).toHaveCount(1);
  await expect(value(page)).toContainText("1");
  // Saved: it stays.
  await page.unroute("**/*", hold);
  await page.getByRole("checkbox", { name: "Bread", exact: true }).click();
  await expect(filled).toHaveCount(2);
  await expect.poll(() => inCartOf(list.tripId)).toEqual(["Bread", "Soap"]);
  await expect(filled).toHaveCount(2);
});

import type { TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addShoppingTo,
  expect,
  houseOfTwo,
  test,
  tripItemsOf,
  type E2eNewcomer,
} from "./fixtures";
import { hydrated, isHebrew, quickAdd, signInTo } from "./helpers";

// Spec 005, T010 (AC-1.9): "+" → "Shopping item" adds to the Supermarket
// list from any screen, with the same suggestions as the list, or to another
// list picked first; then back where it was opened. Each test has a house of
// its own: the newcomer is its admin.

const TEXT = {
  he: {
    title: "הוספת פריט לקנייה",
    list: "רשימה",
    add: "הוספת פריט",
    supermarket: "סופרמרקט",
    pharmacy: "בית מרקחת",
    milk: "חלב",
    milkTyped: "חל",
    plasters: "פלסטרים",
    added: (list: string, name: string) => `נוסף לרשימה ${list}: ${name}`,
    alreadyOn: (list: string, name: string) => `${name} כבר ברשימה ${list}`,
    members: "בני הבית",
  },
  en: {
    title: "Add shopping item",
    list: "List",
    add: "Add an item",
    supermarket: "Supermarket",
    pharmacy: "Pharmacy",
    milk: "Milk",
    milkTyped: "Mi",
    plasters: "Plasters",
    added: (list: string, name: string) => `Added to ${list}: ${name}`,
    alreadyOn: (list: string, name: string) => `${name} is already on ${list}`,
    members: "Members",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** Typed names keep their own direction inside messages: isolation marks aside. */
const plain = (text: string | null) => (text ?? "").replace(/[⁦-⁩]/g, "");

async function shoppingHouse(newcomer: E2eNewcomer, outsider: E2eNewcomer, testInfo: TestInfo) {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Quick add house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  return addShoppingTo(house.houseId, {
    regulars: [{ name: text.milk, group: "dairy", quantity: "2" }],
    otherLists: [text.pharmacy],
  });
}

test("005 AC-1.9 plus adds a shopping item to Supermarket, or to the list picked", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const list = await shoppingHouse(newcomer, outsider, testInfo);
  const pharmacy = list.others[0]!;
  await signInTo(page, newcomer, "/members");
  await hydrated(page);

  // From Members: "+", "Shopping item"; Supermarket is chosen.
  await quickAdd(page, "shopping");
  await page.waitForURL((url) => url.pathname === "/shopping/add");
  expect(new URL(page.url()).searchParams.get("back")).toBe("/members");
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: text.title })).toBeVisible();
  const picker = page.getByLabel(text.list);
  await expect(picker.locator("option:checked")).toHaveText(text.supermarket);
  await expect(picker.locator("option")).toHaveText([text.supermarket, text.pharmacy]);

  // The same suggestions as on the list: one tap adds it, with its quantity.
  const field = page.getByRole("combobox", { name: text.add });
  await field.pressSequentially(text.milkTyped);
  await page.getByRole("option", { name: text.milk, exact: true }).click();
  // Back on Members, with a message saying where it went.
  await page.waitForURL((url) => url.pathname === "/members");
  await expect
    .poll(async () => plain(await page.getByRole("status").last().textContent()))
    .toContain(text.added(text.supermarket, text.milk));
  expect(await tripItemsOf(list.tripId)).toEqual([
    { name: text.milk, group: "dairy", quantity: "2", note: null },
  ]);

  // Again, picking Pharmacy first: the item goes there, not to Supermarket.
  await quickAdd(page, "shopping");
  await page.waitForURL((url) => url.pathname === "/shopping/add");
  await hydrated(page);
  await page.getByLabel(text.list).selectOption({ label: text.pharmacy });
  await page.getByRole("combobox", { name: text.add }).fill(text.plasters);
  await page.getByRole("combobox", { name: text.add }).press("Enter");
  await page.waitForURL((url) => url.pathname === "/members");
  expect((await tripItemsOf(pharmacy.tripId)).map((item) => item.name)).toEqual([text.plasters]);
  expect((await tripItemsOf(list.tripId)).map((item) => item.name)).toEqual([text.milk]);
});

test("005 AC-1.9 quick add opens on the list given, and a name already there isn't added twice", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const list = await shoppingHouse(newcomer, outsider, testInfo);
  const pharmacy = list.others[0]!;
  const path = `/shopping/add?list=${pharmacy.listId}&back=${encodeURIComponent("/shopping")}`;
  await signInTo(page, newcomer, path, "/shopping/add");
  await hydrated(page);
  await expect(page.getByLabel(text.list).locator("option:checked")).toHaveText(text.pharmacy);

  for (const attempt of [1, 2]) {
    await page.getByRole("combobox", { name: text.add }).fill(text.plasters);
    await page.getByRole("combobox", { name: text.add }).press("Enter");
    await page.waitForURL((url) => url.pathname === "/shopping");
    if (attempt === 1) {
      await page.goto(path);
      await hydrated(page);
    }
  }
  await expect
    .poll(async () => plain(await page.getByRole("status").last().textContent()))
    .toContain(text.alreadyOn(text.pharmacy, text.plasters));
  expect((await tripItemsOf(pharmacy.tripId)).map((item) => item.name)).toEqual([text.plasters]);

  // An address on another site is never followed back.
  await page.goto(`/shopping/add?back=${encodeURIComponent("https://example.com/")}`);
  await hydrated(page);
  await page.getByRole("combobox", { name: text.add }).fill(text.milk);
  await page.getByRole("combobox", { name: text.add }).press("Enter");
  await page.waitForURL((url) => url.pathname === "/shopping");
});

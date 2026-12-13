import {
  addDefaultCategories,
  addShoppingTo,
  expect,
  houseOfTwo,
  test,
  type E2eNewcomer,
} from "../fixtures";
import { goTo, hydrated, isHebrew, isWide, openNavigation, signInTo } from "../helpers";

// Spec 005, T008: Shopping in the menu, after Money, at phone and computer
// size (constitution 2.1.0). Each test has a house of its own: the newcomer
// is its admin.

const WORDS = {
  he: {
    money: "כסף",
    shopping: "קניות",
    supermarket: "סופרמרקט",
    milk: "חלב",
    dairy: "מוצרי חלב וביצים",
  },
  en: {
    money: "Money",
    shopping: "Shopping",
    supermarket: "Supermarket",
    milk: "Milk",
    dairy: "Dairy and eggs",
  },
};

async function house(newcomer: E2eNewcomer, outsider: E2eNewcomer, language: "he" | "en") {
  const made = await houseOfTwo("Shopping menu house", newcomer, outsider, language);
  await addDefaultCategories(made.houseId);
  return addShoppingTo(made.houseId, {
    items: [{ name: WORDS[language].milk, group: "dairy" }],
  });
}

test("005 AC-1.1 Shopping is in the menu after Money and opens the list", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const language = isHebrew(testInfo.project.use.locale) ? "he" : "en";
  const words = WORDS[language];
  const list = await house(newcomer, outsider, language);
  await signInTo(page, newcomer, "/");
  await hydrated(page);

  const navigation = await openNavigation(page);
  const names = await navigation.getByRole("link").allTextContents();
  const money = names.indexOf(words.money);
  expect(money).toBeGreaterThanOrEqual(0);
  expect(names[money + 1]).toBe(words.shopping);
  await expect(navigation.getByRole("link", { name: words.shopping }).locator("svg")).toBeVisible();
  if (!isWide(page)) await page.keyboard.press("Escape");

  await goTo(page, words.shopping);
  await page.waitForURL((url) => url.pathname === "/shopping");
  await expect(page.getByRole("heading", { level: 1, name: words.shopping })).toBeVisible();
  // The item is marked current.
  const marked = await openNavigation(page);
  await expect(marked.locator('[aria-current="page"]')).toHaveText(words.shopping);
  if (!isWide(page)) await page.keyboard.press("Escape");

  await page.getByRole("button", { name: new RegExp(words.supermarket) }).click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${list.listId}`);
  await expect(page.getByRole("heading", { level: 1, name: words.supermarket })).toBeVisible();
  await expect(page.getByRole("region", { name: words.dairy })).toContainText(words.milk);
  // Still Shopping in the menu on the list's page.
  if (isWide(page)) {
    await expect(page.getByTestId("side-nav").locator('[aria-current="page"]')).toHaveText(
      words.shopping,
    );
  }
});

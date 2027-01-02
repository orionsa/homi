import type { Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  expect,
  houseOfTwo,
  seedMoneyIn,
  test,
  type E2eNewcomer,
} from "./fixtures";
import { designOf, hydrated, isHebrew, signInTo, watchCspViolations } from "./helpers";

// Spec 003, T010: the month summary on the money screen (User Story 2), on
// the seeded month of example money (scripts/seed-money.ts) in a house of
// the test's own. Its totals were worked out by hand in that file. Since
// spec 009's T020 the money screen always draws the dashboard, which shows
// these numbers in the same sections (by-category, must-or-nice), so these
// keep spec 003's month-summary criteria covered on it.

const TEXT = {
  he: {
    income: "הכנסות",
    expenses: "הוצאות",
    left: "נשאר",
    includesEstimates: "כולל הערכות",
    notYetReal: "מזה ₪4,650.00 משוער או צפוי",
    expected: "צפוי",
    estimate: "הערכה",
    byCategory: "לפי קטגוריה",
    supermarket: "סופר ופארם",
    housing: "דיור",
    other: "הוצאות שונות",
    recurring: "הוצאות קבועות",
    all: "הכול",
    must: "הכרחי",
    nice: "לא הכרחי",
  },
  en: {
    income: "Income",
    expenses: "Expenses",
    left: "What's left",
    includesEstimates: "Includes estimates",
    notYetReal: "₪4,650.00 of it estimated or expected",
    expected: "Expected",
    estimate: "Estimate",
    byCategory: "By category",
    supermarket: "Supermarket and pharmacy",
    housing: "Housing",
    other: "Other expenses",
    recurring: "Recurring expenses",
    all: "All",
    must: "Must",
    nice: "Nice-to-have",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

async function seededHouse(newcomer: E2eNewcomer, outsider: E2eNewcomer, testInfo: TestInfo) {
  const house = await houseOfTwo("Seeded money", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  await seedMoneyIn(house);
  return house;
}

/** A summary tile's amount: the term's definition. */
const tile = (page: Page, name: string) =>
  page.locator("dl div").filter({ has: page.getByRole("term").getByText(name, { exact: true }) });
/** The month's expenses: a tile, or in the new look the summary card above the tiles (spec 012, AC-3.5). */
const expenses = (page: Page, name: string, testInfo: TestInfo) =>
  designOf(testInfo) === "look" ? page.getByTestId("summary-card") : tile(page, name);

const listItems = (page: Page) =>
  page.locator("section[aria-labelledby=month-expenses]").getByRole("listitem");

test("003 AC-2.1 this month's income, expenses and what's left", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const violations = watchCspViolations(page);
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  // The plan's goal: the money screen in about a second on the seeded month.
  const started = Date.now();
  await page.reload();
  const took = Date.now() - started;
  testInfo.annotations.push({ type: "timing", description: `money screen: ${took} ms` });
  console.log(`[timing] money screen with the seeded month: ${took} ms`);

  await expect(tile(page, text.income)).toContainText("₪21,673.00");
  await expect(expenses(page, text.expenses, testInfo)).toContainText("₪7,486.90");
  await expect(tile(page, text.left)).toContainText("₪14,186.10");
  // AC-2.3: how much is estimated or expected, and the mark.
  await expect(page.getByText(text.notYetReal, { exact: true })).toBeVisible();
  // Exact: spec 009's "Compared with" note starts with the same words.
  await expect(page.getByText(text.includesEstimates, { exact: true })).toBeVisible();
  // AC-2.5: must and nice-to-have (spec 009's dashboard draws them as a
  // split bar in the same section, so the section is checked, not a tile).
  const mustOrNice = page.locator("section[aria-labelledby=must-or-nice]");
  await expect(mustOrNice).toContainText(text.must);
  await expect(mustOrNice).toContainText("₪5,442.40");
  await expect(mustOrNice).toContainText(text.nice);
  await expect(mustOrNice).toContainText("₪2,044.50");
  expect(violations).toEqual([]);
});

test("003 AC-1.5 unpaid bills are listed with their mark", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  const mortgage = listItems(page).filter({ hasText: "Mortgage" });
  await expect(mortgage).toContainText("₪4,200.00");
  await expect(mortgage).toContainText(text.expected);
  const electricity = listItems(page).filter({ hasText: "Electricity" });
  await expect(electricity).toContainText("₪450.00");
  await expect(electricity).toContainText(text.estimate);
  // A real expense has neither mark.
  const shop = listItems(page).filter({ hasText: "Weekly shop" });
  await expect(shop).not.toContainText(text.expected);
  await expect(shop).not.toContainText(text.estimate);
});

test("2027-01-02 recurring expenses have a card of their own, at the bottom", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  const other = page.locator("section[aria-labelledby=other-expenses]");
  const recurring = page.locator("section[aria-labelledby=recurring-expenses]");
  await expect(other.getByRole("heading")).toHaveText(text.other);
  await expect(recurring.getByRole("heading")).toHaveText(text.recurring);
  await expect(recurring).toContainText("Mortgage");
  await expect(recurring).toContainText("Electricity");
  await expect(recurring).not.toContainText("Weekly shop");
  await expect(other).toContainText("Weekly shop");
  await expect(other).not.toContainText("Mortgage");
  const above = (await other.boundingBox())!;
  expect((await recurring.boundingBox())!.y).toBeGreaterThanOrEqual(above.y + above.height);
  // Filtered to a category with only recurring expenses, the other card isn't drawn.
  await page
    .locator("section[aria-labelledby=by-category]")
    .getByRole("link", { name: new RegExp(text.housing) })
    .click();
  await expect(page).toHaveURL(/category=/);
  await expect(recurring.getByRole("listitem")).toHaveCount(1);
  await expect(other).toHaveCount(0);
});

test("003 AC-2.4 tapping a category filters the list", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await seededHouse(newcomer, outsider, testInfo);
  void house;
  await signInTo(page, newcomer, "/money");
  await hydrated(page);
  const byCategory = page.locator("section[aria-labelledby=by-category]");
  await expect(byCategory.getByRole("listitem").first()).toContainText("₪4,200.00");
  await byCategory.getByRole("link", { name: new RegExp(text.supermarket) }).click();
  await expect(page).toHaveURL(/category=/);
  await expect(listItems(page)).toHaveCount(1);
  await expect(listItems(page).first()).toContainText("Weekly shop");
  // Moving to another month keeps the filter (the product owner, 2026-12-19).
  const filtered = new URL(page.url()).searchParams.get("category");
  const shownMonth = new URL(page.url()).searchParams.get("month");
  await page.getByRole("link", { name: /^(החודש הקודם|Previous month)$/ }).click();
  // Wait for the month to change, so "back" below returns to the filtered month.
  await expect(page).not.toHaveURL(new RegExp(`month=${shownMonth}`));
  await expect(page).toHaveURL(new RegExp(`category=${filtered}`));
  await expect(page.getByText(text.supermarket).first()).toBeVisible();
  await page.goBack();
  await expect(listItems(page)).toHaveCount(1);
  await page.getByRole("link", { name: text.all, exact: true }).click();
  await expect(page).not.toHaveURL(/category=/);
  await expect(listItems(page)).not.toHaveCount(1);
});

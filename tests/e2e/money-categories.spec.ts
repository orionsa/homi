import type { Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addExpenseTo,
  expect,
  houseOfTwo,
  test,
  type E2eNewcomer,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";
import { thisMonth } from "./money-dates";

// Spec 003, T022: the house's categories in money settings (User Story 7),
// on both phone profiles and in both languages.

const TEXT = {
  he: {
    settings: "הגדרות כסף",
    categories: "קטגוריות",
    name: "שם",
    otherEmoji: "אימוג'י אחר",
    add: "הוספת הקטגוריה",
    added: "הקטגוריה נוספה",
    save: "שמירה",
    saved: "הקטגוריה נשמרה",
    housing: "דיור",
    bills: "חשבונות",
    car: "רכב",
    moveUp: (name: string) => `הזזת ${name} למעלה`,
    hide: (name: string) => `הסתרת ${name}`,
    show: (name: string) => `הצגת ${name}`,
    hidden: "מוסתרת",
    amount: "סכום",
    moveTo: "להעביר אל",
    delete: "מחיקת הקטגוריה",
    deleted: "הקטגוריה נמחקה",
  },
  en: {
    settings: "Money settings",
    categories: "Categories",
    name: "Name",
    otherEmoji: "Another emoji",
    add: "Add category",
    added: "Category added",
    save: "Save",
    saved: "Category saved",
    housing: "Housing",
    bills: "Bills",
    car: "Car",
    moveUp: (name: string) => `Move ${name} up`,
    hide: (name: string) => `Hide ${name}`,
    show: (name: string) => `Show ${name}`,
    hidden: "Hidden",
    amount: "Amount",
    moveTo: "Move them to",
    delete: "Delete category",
    deleted: "Category deleted",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

async function house(newcomer: E2eNewcomer, outsider: E2eNewcomer, testInfo: TestInfo) {
  const made = await houseOfTwo("Categories house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(made.houseId);
  return made;
}

const order = (page: Page) =>
  page
    .getByRole("list", { name: TEXT.en.categories })
    .or(page.getByRole("list", { name: TEXT.he.categories }));

test("003 AC-7.2 adding and renaming a category", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await house(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  await page.getByRole("link", { name: text.settings }).click();
  await page.getByRole("link", { name: text.categories, exact: true }).click();
  await page.waitForURL(/\/money\/settings\/categories$/);
  await hydrated(page);
  const add = page.locator("section[aria-labelledby=add-category]");
  await add.getByLabel(text.name).fill("Pets");
  await add.getByLabel(text.otherEmoji).fill("🐶");
  await add.getByRole("button", { name: text.add }).click();
  await expect(page.getByText(text.added, { exact: true })).toBeVisible();
  await expect(order(page).getByRole("listitem").last()).toContainText("Pets");

  // Renamed: the new name shows everywhere, as typed.
  await order(page).getByRole("link", { name: "Pets" }).click();
  await page.waitForURL(/\/money\/settings\/categories\/[0-9a-f-]{36}$/);
  await hydrated(page);
  await page.getByLabel(text.name).fill("Dog");
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await page.waitForURL(/\/money\/settings\/categories$/);
  await expect(order(page).getByRole("link", { name: "Dog" })).toBeVisible();
  await page.goto("/money/expenses/new");
  await expect(page.getByRole("radio", { name: "Dog" })).toHaveCount(1);
});

test("003 AC-7.3 reordering categories", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await house(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money/settings/categories");
  await hydrated(page);
  await expect(order(page).getByRole("listitem").first()).toContainText(text.housing);
  await page.getByRole("button", { name: text.moveUp(text.bills) }).click();
  await expect(order(page).getByRole("listitem").first()).toContainText(text.bills);
  await page.goto("/money/expenses/new");
  await expect(page.getByRole("radio").first()).toHaveAccessibleName(text.bills);
});

test("003 AC-7.4 a long name keeps its hide and move buttons beside it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await house(newcomer, outsider, testInfo);
  await page.setViewportSize({ width: 320, height: 720 });
  await signInTo(page, newcomer, "/money/settings/categories");
  await hydrated(page);
  // 30 characters, the longest a category's name can be.
  const long = "Kids, school and afterschool c";
  const add = page.locator("section[aria-labelledby=add-category]");
  await add.getByLabel(text.name).fill(long);
  await add.getByLabel(text.otherEmoji).fill("🎒");
  await add.getByRole("button", { name: text.add }).click();
  await expect(page.getByText(text.added, { exact: true })).toBeVisible();

  const row = order(page).getByRole("listitem").filter({ hasText: long });
  const name = (await row.getByRole("link", { name: long }).boundingBox())!;
  const hide = (await row.getByRole("button", { name: text.hide(long) }).boundingBox())!;
  const up = (await row.getByRole("button", { name: text.moveUp(long) }).boundingBox())!;
  // The buttons sit on the name's line, not under it (the name wraps instead).
  for (const button of [hide, up]) {
    expect(button.y + button.height / 2).toBeGreaterThan(name.y);
    expect(button.y + button.height / 2).toBeLessThan(name.y + name.height);
  }
  // And nothing sticks out of the screen.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(320);
});

test("003 AC-7.4 hiding a category", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  await addExpenseTo(made.houseId, {
    paidBy: made.adminId,
    category: "car",
    amount: 5000,
    paidOn: `${thisMonth()}-01`,
    description: "Fuel",
  });
  await signInTo(page, newcomer, "/money/settings/categories");
  await hydrated(page);
  await page.getByRole("button", { name: text.hide(text.car) }).click();
  await expect(order(page).getByRole("listitem").filter({ hasText: text.car })).toContainText(
    text.hidden,
  );
  await page.goto("/money/expenses/new");
  await expect(page.getByRole("radio", { name: text.car })).toHaveCount(0);
  // Still on its expense and in the totals.
  await page.goto("/money");
  await expect(page.locator("section[aria-labelledby=by-category]")).toContainText(text.car);
  await page.goto("/money/settings/categories");
  await hydrated(page);
  await page.getByRole("button", { name: text.show(text.car) }).click();
  await expect(order(page).getByRole("listitem").filter({ hasText: text.car })).not.toContainText(
    text.hidden,
  );
});

test("003 AC-7.5 deleting a category in use moves its expenses first", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  await addExpenseTo(made.houseId, {
    paidBy: made.adminId,
    category: "car",
    amount: 5000,
    paidOn: `${thisMonth()}-01`,
    description: "Fuel",
  });
  await signInTo(page, newcomer, "/money/settings/categories");
  await order(page).getByRole("link", { name: text.car }).click();
  await page.waitForURL(/\/money\/settings\/categories\/[0-9a-f-]{36}$/);
  await hydrated(page);
  await page.getByLabel(text.moveTo).selectOption({ label: `🏠 ${text.housing}` });
  await page.getByRole("button", { name: text.delete }).click();
  await page.waitForURL(/\/money\/settings\/categories$/);
  await expect(page.getByText(text.deleted, { exact: true })).toBeVisible();
  await expect(order(page).getByRole("link", { name: text.car })).toHaveCount(0);
  await page.goto("/money");
  await expect(
    page
      .locator("section[aria-labelledby=month-expenses]")
      .getByRole("listitem")
      .filter({ hasText: "Fuel" }),
  ).toContainText(text.housing);
});

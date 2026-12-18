import type { Page, TestInfo } from "@playwright/test";

import { addDefaultCategories, expect, hideCategory, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 009, T006: money settings → Budgets (User Story 1), on both phone
// profiles and in both languages. Locally every release switch is on.

const TEXT = {
  he: {
    settingsBudgets: "תקציבים",
    appliesFromNow: "שינויים חלים מהחודש הזה והלאה",
    noBudget: "אין תקציב",
    gifts: "מתנות ואירועים",
    leisure: "פנאי",
    order: ["דיור", "חשבונות", "סופר ופארם", "אוכל בחוץ", "רכב"],
    amount: "תקציב חודשי",
    save: "שמירה",
    remove: "הסרת התקציב",
    saved: "התקציב נשמר",
    removed: "התקציב הוסר",
    undo: "ביטול",
    restored: "התקציב חזר",
    hiddenTitle: "קטגוריות מוסתרות עם תקציב",
    zero: "הסכום צריך להיות גדול מ־₪0.",
    checklist: "להשלים את ההגדרה",
    listLabel: "קטגוריות והתקציב שלהן",
  },
  en: {
    settingsBudgets: "Budgets",
    appliesFromNow: "Changes apply from this month on",
    noBudget: "No budget",
    gifts: "Gifts and events",
    leisure: "Leisure",
    order: ["Housing", "Bills", "Supermarket and pharmacy", "Food out", "Car"],
    amount: "Monthly budget",
    save: "Save",
    remove: "Remove budget",
    saved: "Budget saved",
    removed: "Budget removed",
    undo: "Undo",
    restored: "Budget restored",
    hiddenTitle: "Hidden categories with a budget",
    zero: "The amount must be more than ₪0.",
    checklist: "Finish setting up",
    listLabel: "Categories and their budgets",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** The main list's rows (each a button named "<category>: <budget>"). */
const rows = (page: Page, listLabel: string) =>
  page.getByRole("list", { name: listLabel }).getByRole("button");

/** The row of one category, by the start of its name. */
const rowOf = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^[^:]*${name}[^:]*: `) });

async function setAmount(page: Page, name: string, amount: string, saveLabel: string) {
  await rowOf(page, name).first().click();
  const field = page.getByRole("dialog").getByRole("textbox");
  await field.fill(amount);
  await page.getByRole("dialog").getByRole("button", { name: saveLabel, exact: true }).click();
}

test("009 AC-1.1 Budgets lists the house's categories in order with their budget or No budget", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Budgets list house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  await signInTo(page, newcomer, "/money/settings");
  await page.getByRole("link", { name: text.settingsBudgets, exact: true }).click();
  await page.waitForURL("**/money/settings/budgets");
  await expect(page.getByText(text.appliesFromNow)).toBeVisible();
  const names = await rows(page, text.listLabel).allTextContents();
  expect(names).toHaveLength(14);
  // In the house's order, each "No budget".
  for (const [index, name] of text.order.entries()) {
    expect(names[index], name).toContain(name);
    expect(names[index], name).toContain(text.noBudget);
  }
});

test("009 AC-1.2 an adult sets a budget in shekels and agorot; 009 AC-1.3 changing it shows the new amount; 009 AC-1.4 removing it can be undone from the toast", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Budgets set house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  // Signed in as the adult (not the admin): every adult can set budgets.
  await signInTo(page, outsider, "/money/settings/budgets");
  await hydrated(page);

  // ₪0 is refused with the amount's own reason.
  await setAmount(page, text.gifts, "0", text.save);
  await expect(page.getByRole("dialog").getByText(text.zero)).toBeVisible();

  // AC-1.2: ₪500.50.
  await page.getByRole("dialog").getByRole("textbox").fill("500.50");
  await page.getByRole("dialog").getByRole("button", { name: text.save, exact: true }).click();
  await expect(page.getByText(text.saved, { exact: true })).toBeVisible();
  await expect(rowOf(page, text.gifts)).toContainText("₪500.50");

  // AC-1.3: changed to ₪600.
  await setAmount(page, text.gifts, "600", text.save);
  await expect(rowOf(page, text.gifts)).toContainText("₪600.00");

  // AC-1.4: removed, then undone from the toast.
  await rowOf(page, text.gifts).click();
  await page.getByRole("dialog").getByRole("button", { name: text.remove }).click();
  await expect(page.getByText(text.removed, { exact: true })).toBeVisible();
  await expect(rowOf(page, text.gifts)).toContainText(text.noBudget);
  await page.getByRole("button", { name: text.undo, exact: true }).click();
  await expect(page.getByText(text.restored, { exact: true })).toBeVisible();
  await expect(rowOf(page, text.gifts)).toContainText("₪600.00");
});

test("009 AC-1.5 a hidden category with a budget is under Hidden categories with a budget", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Budgets hidden house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  await signInTo(page, newcomer, "/money/settings/budgets");
  await hydrated(page);
  await setAmount(page, text.leisure, "900", text.save);
  await expect(page.getByText(text.saved, { exact: true })).toBeVisible();
  // Hidden categories without a budget aren't listed at all.
  await hideCategory(house.houseId, "leisure");
  await hideCategory(house.houseId, "loans");
  await page.reload();
  const hidden = page.getByRole("region", { name: text.hiddenTitle });
  await expect(hidden.getByRole("button")).toHaveCount(1);
  await expect(hidden.getByRole("button")).toContainText(text.leisure);
  await expect(hidden.getByRole("button")).toContainText("₪900.00");
  await expect(rows(page, text.listLabel)).toHaveCount(12);
});

test("009 AC-1.6 the setup checklist and money setup say nothing about budgets", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Setup check house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  await signInTo(page, newcomer, "/");
  await expect(page.getByRole("region", { name: text.checklist })).toBeVisible();
  await expect(page.getByText(/תקציב|budget/i)).toHaveCount(0);
  await page.goto("/setup/money");
  await hydrated(page);
  await expect(page.getByText(/תקציב|budget/i)).toHaveCount(0);
});

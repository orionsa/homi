import type { Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addIncomeWithoutEntries,
  expect,
  houseOfTwo,
  leaveHouse,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";
import { addMonths, thisMonth } from "./money-dates";

// Spec 003, T016: the income screens (User Story 4), on both phone profiles
// and in both languages. Each test has a house of its own: `newcomer` is its
// admin, `outsider` its adult.

const TEXT = {
  he: {
    income: "הכנסות",
    add: "הכנסה",
    everyMonth: "כל חודש",
    name: "שם",
    amount: "סכום",
    monthlyAmount: "סכום לחודש",
    whose: "של מי",
    household: "של הבית",
    startsMonth: "מחודש",
    endsMonth: "עד חודש (לא חובה)",
    description: "תיאור",
    save: "שמירה",
    added: "ההכנסה נוספה",
    saved: "ההכנסה נשמרה",
    justThis: "רק הפעם",
    fromNow: "מעכשיו והלאה",
    delete: "מחיקה",
    deleted: "ההכנסה נמחקה",
    undo: "ביטול",
    restored: "ההכנסה הוחזרה",
    oneOff: "חד־פעמית",
    ended: "הסתיימה",
    previousMonth: "החודש הקודם",
    notInHouse: "בחרו מישהו שנמצא בבית.",
  },
  en: {
    income: "Income",
    add: "Income",
    everyMonth: "Every month",
    name: "Name",
    amount: "Amount",
    monthlyAmount: "Amount a month",
    whose: "Whose",
    household: "The household",
    startsMonth: "From month",
    endsMonth: "Until month (optional)",
    description: "Description",
    save: "Save",
    added: "Income added",
    saved: "Income saved",
    justThis: "Just this one",
    fromNow: "From now on",
    delete: "Delete",
    deleted: "Income deleted",
    undo: "Undo",
    restored: "Income restored",
    oneOff: "One-off",
    ended: "Ended",
    previousMonth: "Previous month",
    notInHouse: "Choose someone who is in the house.",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

async function house(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
): Promise<E2eHouse> {
  const made = await houseOfTwo("Income house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(made.houseId);
  return made;
}

const monthRows = (page: Page, text: string) =>
  page
    .locator("section[aria-labelledby=month-income]")
    .getByRole("listitem")
    .filter({ hasText: text });
const recurringRows = (page: Page, text: string) =>
  page
    .locator("section[aria-labelledby=recurring-income]")
    .getByRole("listitem")
    .filter({ hasText: text });

/** Sets up "Salary share" for the adult through the form, from `startsMonth`. */
async function setUpContribution(
  page: Page,
  text: (typeof TEXT)["en"],
  adultName: string,
  startsMonth: string,
) {
  await page.goto("/money/income/new");
  await hydrated(page);
  await page.getByRole("radio", { name: text.everyMonth }).locator("..").click();
  await page.getByLabel(text.name).fill("Salary share");
  await page.getByLabel(text.monthlyAmount).fill("8000");
  await page.getByLabel(text.whose).selectOption({ label: adultName });
  await page.getByLabel(text.startsMonth).selectOption(startsMonth);
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/money/income");
  await expect(page.getByText(text.added, { exact: true })).toBeVisible();
}

test("003 AC-4.1 setting up a contribution", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  await page.getByRole("link", { name: text.income, exact: true }).click();
  await page.waitForURL(/\/money\/income/);
  await setUpContribution(page, text, made.adultName, thisMonth());
  await expect(monthRows(page, "Salary share")).toContainText("₪8,000.00");
  await expect(monthRows(page, "Salary share")).toContainText(made.adultName);
  await expect(recurringRows(page, "Salary share")).toContainText("₪8,000.00");
});

// Each address is opened first in a house of its own, so each proves it adds the income itself.
for (const address of ["/money", "/money/income", "/money/year"]) {
  test(`003 AC-4.2 ${address} has this month's recurring income when the job hasn't run`, async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const made = await house(newcomer, outsider, testInfo);
    await addIncomeWithoutEntries(made.houseId, {
      name: "Salary",
      amount: 800000,
      startsMonth: thisMonth(),
    });
    await signInTo(page, newcomer, address);
    const shown =
      address === "/money/income"
        ? monthRows(page, "Salary")
        : page.getByRole("main").getByText("₪8,000.00").first();
    await expect(shown).toContainText("₪8,000.00");
  });
}

test("003 AC-4.3 adding a bonus", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await house(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money/income/new");
  await hydrated(page);
  await page.getByLabel(text.amount).fill("500");
  await page.getByLabel(text.whose).selectOption({ label: text.household });
  await page.getByLabel(text.description).fill("Bonus");
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/money/income");
  const row = monthRows(page, "Bonus");
  await expect(row).toContainText("₪500.00");
  await expect(row).toContainText(text.household);
  await expect(row).toContainText(text.oneOff);
});

test("003 AC-4.3 an owner who left the house is refused and the form keeps what was typed", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money/income/new");
  await hydrated(page);
  await page.getByLabel(text.amount).fill("500");
  await page.getByLabel(text.whose).selectOption({ label: made.adultName });
  await page.getByLabel(text.description).fill("Bonus");
  // The owner leaves the house while the form is open: the server refuses it.
  await leaveHouse(made.adultId);
  await page.getByRole("button", { name: text.save }).click();

  // The message shows, and nothing typed is lost: choose the household and save.
  await expect(page.getByText(text.notInHouse)).toBeVisible();
  await expect(page.getByLabel(text.amount)).toHaveValue("500");
  await expect(page.getByLabel(text.whose)).toHaveValue(made.adultId);
  await expect(page.getByLabel(text.description)).toHaveValue("Bonus");
  await page.getByLabel(text.whose).selectOption({ label: text.household });
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/money/income");
  await expect(monthRows(page, "Bonus")).toContainText("₪500.00");
});

test("003 AC-4.4 changing an entry just this month", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money/income");
  await setUpContribution(page, text, made.adultName, addMonths(thisMonth(), -1));

  // This month only: ₪8,500.00; last month stays ₪8,000.00.
  await monthRows(page, "Salary share").getByRole("link").click();
  await page.waitForURL(/\/money\/income\/entries\//);
  await hydrated(page);
  await page.getByLabel(text.amount).fill("8500");
  await page.getByRole("radio", { name: text.justThis }).locator("..").click();
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/money/income");
  await expect(monthRows(page, "Salary share")).toContainText("₪8,500.00");
  await page.getByRole("link", { name: text.previousMonth }).click();
  await expect(monthRows(page, "Salary share")).toContainText("₪8,000.00");

  // From now on, from last month: last month and this month both ₪9,000.00.
  await monthRows(page, "Salary share").getByRole("link").click();
  await page.waitForURL(/\/money\/income\/entries\//);
  await hydrated(page);
  await page.getByLabel(text.amount).fill("9000");
  await page.getByRole("radio", { name: text.fromNow }).locator("..").click();
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/money/income");
  await expect(monthRows(page, "Salary share")).toContainText("₪9,000.00");
  await page.goto("/money/income");
  await expect(monthRows(page, "Salary share")).toContainText("₪9,000.00");
});

test("003 AC-4.5 the month's income list", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await house(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money/income/new");
  await hydrated(page);
  await page.getByLabel(text.amount).fill("250");
  await page.getByLabel(text.description).fill("Sold the bike");
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/money/income");

  await monthRows(page, "Sold the bike").getByRole("link").click();
  await page.waitForURL(/\/money\/income\/entries\//);
  await hydrated(page);
  await page.getByRole("button", { name: text.delete }).click();
  await page.waitForURL((url) => url.pathname === "/money/income");
  await expect(page.getByText(text.deleted, { exact: true })).toBeVisible();
  await expect(monthRows(page, "Sold the bike")).toHaveCount(0);
  await page.getByRole("button", { name: text.undo }).click();
  await expect(page.getByText(text.restored, { exact: true })).toBeVisible();
  await expect(monthRows(page, "Sold the bike")).toContainText("₪250.00");
});

test("003 AC-4.6 stopping recurring income", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money/income");
  await setUpContribution(page, text, made.adultName, addMonths(thisMonth(), -1));
  await recurringRows(page, "Salary share").getByRole("link").click();
  await page.waitForURL(/\/money\/income\/recurring\//);
  await hydrated(page);
  await page.getByLabel(text.endsMonth).selectOption(addMonths(thisMonth(), -1));
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/money/income");
  await expect(recurringRows(page, "Salary share")).toContainText(text.ended);
});

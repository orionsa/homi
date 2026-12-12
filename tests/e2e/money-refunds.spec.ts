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
import { addMonths, thisMonth } from "./money-dates";

// Spec 003, T019: the refund screens (User Story 5), on both phone profiles
// and in both languages.

const TEXT = {
  he: {
    refund: "החזר",
    amount: "הסכום שהוחזר",
    description: "תיאור",
    save: "שמירת ההחזר",
    added: "ההחזר נוסף",
    tooLarge: "זה יותר ממה שאפשר להחזיר. אפשר להחזיר עוד עד ₪3,000.00.",
    paid: "שולם",
    refunded: "הוחזר",
    finalCost: "עלות סופית",
    expenseAmount: "סכום",
    expenseSave: "שמירה",
    belowRefunds: "הסכום לא יכול להיות נמוך ממה שכבר הוחזר.",
    delete: "מחיקת ההחזר",
    deleted: "ההחזר נמחק",
    undo: "ביטול",
    restored: "ההחזר הוחזר",
  },
  en: {
    refund: "Refund",
    amount: "Amount refunded",
    description: "Description",
    save: "Save refund",
    added: "Refund added",
    tooLarge: "That's more than can be refunded. At most ₪3,000.00 can still be refunded.",
    paid: "Paid",
    refunded: "Refunded",
    finalCost: "Final cost",
    expenseAmount: "Amount",
    expenseSave: "Save",
    belowRefunds: "The amount can't be less than what was already refunded.",
    delete: "Delete refund",
    deleted: "Refund deleted",
    undo: "Undo",
    restored: "Refund restored",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** A house with last month's ₪3,000.00 flight; returns the expense's id. */
async function houseWithFlight(newcomer: E2eNewcomer, outsider: E2eNewcomer, testInfo: TestInfo) {
  const house = await houseOfTwo("Refund house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  return addExpenseTo(house.houseId, {
    paidBy: house.adminId,
    category: "leisure",
    amount: 300000,
    paidOn: `${addMonths(thisMonth(), -1)}-05`,
    description: "Flight",
    isMust: false,
  });
}

const cost = (page: Page, label: string) =>
  page
    .locator("section[aria-labelledby=expense-cost] dl div")
    .filter({ has: page.getByRole("term").getByText(label, { exact: true }) });

async function addRefund(page: Page, text: (typeof TEXT)["en"], expenseId: string, amount: string) {
  await page.goto(`/money/expenses/${expenseId}`);
  await hydrated(page);
  await page.getByRole("link", { name: text.refund, exact: true }).click();
  await page.waitForURL(/\/refund$/);
  await hydrated(page);
  await page.getByLabel(text.amount).fill(amount);
  await page.getByLabel(text.description).fill("One seat");
  await page.getByRole("button", { name: text.save }).click();
}

test("003 AC-5.1 adding a refund", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const expenseId = await houseWithFlight(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, `/money/expenses/${expenseId}`);
  await addRefund(page, text, expenseId, "600");
  await page.waitForURL((url) => url.pathname === `/money/expenses/${expenseId}`);
  await expect(page.getByText(text.added, { exact: true })).toBeVisible();
  await expect(
    page.locator("section[aria-labelledby=expense-cost]").getByRole("listitem"),
  ).toContainText("One seat");
});

test("003 AC-5.2 too large a refund is refused with what's left", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const expenseId = await houseWithFlight(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, `/money/expenses/${expenseId}`);
  await addRefund(page, text, expenseId, "3000.01");
  await expect(page.getByText(text.tooLarge)).toBeVisible();
});

test("003 AC-5.5 the expense shows paid, refunded and final cost", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const expenseId = await houseWithFlight(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, `/money/expenses/${expenseId}`);
  await addRefund(page, text, expenseId, "600");
  await page.waitForURL((url) => url.pathname === `/money/expenses/${expenseId}`);
  await expect(cost(page, text.paid)).toContainText("₪3,000.00");
  await expect(cost(page, text.refunded)).toContainText("₪600.00");
  await expect(cost(page, text.finalCost)).toContainText("₪2,400.00");
  // The month's list counts what it finally cost.
  await page.goto(`/money?month=${addMonths(thisMonth(), -1)}`);
  await expect(
    page
      .locator("section[aria-labelledby=month-expenses]")
      .getByRole("listitem")
      .filter({ hasText: "Flight" }),
  ).toContainText("₪2,400.00");
});

test("003 AC-5.6 lowering below the refunds is refused", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const expenseId = await houseWithFlight(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, `/money/expenses/${expenseId}`);
  await addRefund(page, text, expenseId, "600");
  await page.waitForURL((url) => url.pathname === `/money/expenses/${expenseId}`);
  await hydrated(page);
  await page.getByLabel(text.expenseAmount, { exact: true }).fill("500");
  await page.getByRole("button", { name: text.expenseSave, exact: true }).click();
  await expect(page.getByText(text.belowRefunds)).toBeVisible();
});

test("003 AC-5.7 deleting and restoring a refund", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const expenseId = await houseWithFlight(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, `/money/expenses/${expenseId}`);
  await addRefund(page, text, expenseId, "600");
  await page.waitForURL((url) => url.pathname === `/money/expenses/${expenseId}`);
  await page
    .locator("section[aria-labelledby=expense-cost]")
    .getByRole("listitem")
    .getByRole("link")
    .click();
  await page.waitForURL(/\/money\/refunds\//);
  await hydrated(page);
  await page.getByRole("button", { name: text.delete }).click();
  await page.waitForURL((url) => url.pathname === `/money/expenses/${expenseId}`);
  await expect(cost(page, text.finalCost)).toContainText("₪3,000.00");
  await page.getByRole("button", { name: text.undo }).click();
  await expect(page.getByText(text.restored, { exact: true })).toBeVisible();
  await expect(cost(page, text.finalCost)).toContainText("₪2,400.00");
});

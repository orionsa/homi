import type { Page, TestInfo } from "@playwright/test";

import { formatMoney } from "../../../src/lib/format";

import {
  addBudgetTo,
  addDefaultCategories,
  expect,
  houseOfTwo,
  seedMoneyIn,
  test,
  type E2eNewcomer,
} from "../fixtures";
import { designOf, hydrated, isHebrew, signInTo } from "../helpers";
import { addMonths, thisMonth } from "../money-dates";

// Spec 012, T006: Money in the new look, with its summary card, on the seeded
// months of example money (scripts/seed-money.ts) in a house of the test's
// own. What the dashboard shows is specs 003's and 009's tests
// (tests/e2e/money-*.spec.ts), which run in both designs.

const TEXT = {
  he: {
    expenses: "הוצאות",
    income: "הכנסות",
    left: "נשאר",
    leftInBudgets: "בתקציבים",
    over: "מהתקציב",
    notYetReal: "מזה ₪4,650.00 משוער או צפוי",
    includesEstimates: "כולל הערכות",
    empty: "אין עדיין כלום בחודש הזה",
    amount: "סכום",
    foodOut: "אוכל בחוץ",
    save: "שמירה",
  },
  en: {
    expenses: "Expenses",
    income: "Income",
    left: "What's left",
    leftInBudgets: "left in budgets",
    over: "over budget",
    notYetReal: "₪4,650.00 of it estimated or expected",
    includesEstimates: "Includes estimates",
    empty: "Nothing in this month yet",
    amount: "Amount",
    foodOut: "Food out",
    save: "Save",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const inLook = (testInfo: TestInfo) => designOf(testInfo) === "look";
const card = (page: Page) => page.getByTestId("summary-card");
const value = (page: Page) => page.getByTestId("summary-value");
const part = (page: Page, id: string) => page.locator(`section[aria-labelledby=${id}]`);

/** The seeded house: budgets kept this month, and one gone over last month. */
async function seededHouse(newcomer: E2eNewcomer, outsider: E2eNewcomer, testInfo: TestInfo) {
  const house = await houseOfTwo("Look money house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  await seedMoneyIn(house);
  await addBudgetTo(house.houseId, "food_out", 15000, addMonths(thisMonth(), -1));
  await addBudgetTo(house.houseId, "food_out", 8000, thisMonth());
  await addBudgetTo(house.houseId, "supermarket", 60000, thisMonth());
  await addBudgetTo(house.houseId, "bills", 100000, thisMonth());
  return house;
}

/** Every amount written in a text, in agorot. */
function amountsIn(text: string): number[] {
  return [...text.matchAll(/₪([\d,]+)\.(\d\d)/g)].map(
    ([, shekels, agorot]) => Number(shekels!.replaceAll(",", "")) * 100 + Number(agorot),
  );
}

test("012 AC-3.1 Money opens with the month's expenses", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  const terms = page.locator("dl").first().getByRole("term");
  if (!inLook(testInfo)) {
    await expect(card(page)).toHaveCount(0);
    await expect(terms).toHaveText([text.income, text.expenses, text.left]);
    return;
  }
  await expect(value(page)).toHaveText("₪7,486.90");
  await expect(card(page)).toContainText(text.expenses);
  await expect(terms).toHaveText([text.income, text.left]);
  await expect(page.getByText(text.includesEstimates, { exact: true })).toBeVisible();
  // Under the month picker and above everything else, at both widths.
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const top = (await card(page).boundingBox())!;
    const picker = (await page
      .getByRole("navigation")
      .filter({ hasText: /20\d\d/ })
      .boundingBox())!;
    expect(top.y).toBeGreaterThanOrEqual(picker.y + picker.height);
    for (const id of ["by-category", "trend", "month-expenses"]) {
      expect((await part(page, id).boundingBox())!.y).toBeGreaterThan(top.y + top.height);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  // The category filter changes the list, not the card.
  await page.setViewportSize({ width: 390, height: 900 });
  await part(page, "by-category").getByRole("link").filter({ hasText: text.foodOut }).click();
  await page.waitForURL(/category=/);
  await expect(value(page)).toHaveText("₪7,486.90");
});

test("012 AC-3.2 the number equals the category chart's total, and what's left equals Budgets, to the agora", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.skip(!inLook(testInfo), "Today's design has no summary card.");
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  const seen: string[] = [];
  for (const month of [-1, 0, 1].map((step) => addMonths(thisMonth(), step))) {
    await page.goto(`/money?month=${month}`);
    const rows = await part(page, "by-category").locator("li[data-slice]").allInnerTexts();
    const total = rows.reduce((sum, row) => sum + amountsIn(row)[0]!, 0);
    if (rows.length === 0) {
      // A month with nothing in it has no card, only its own words.
      await expect(card(page)).toHaveCount(0);
      await expect(page.getByText(text.empty)).toBeVisible();
      seen.push("empty");
      continue;
    }
    await expect(value(page)).toHaveText(formatMoney(total));
    const [spent, budget] = amountsIn(await page.locator("#budgets-total").innerText());
    const over = spent! > budget!;
    // Drawn, and in the sentence.
    const words = card(page).getByText(over ? text.over : text.leftInBudgets);
    await expect(words).toHaveCount(2);
    for (const each of await words.allInnerTexts()) {
      expect(amountsIn(each)).toContain(Math.abs(budget! - spent!));
    }
    // All the bars only from 100%, and none while nothing is spent.
    const empty = await card(page).locator('[data-bar="empty"]').count();
    expect(empty === 0).toBe(spent! >= budget!);
    expect(empty === 20).toBe(spent === 0);
    seen.push(over ? "over" : "left");
  }
  // The three months cover both.
  expect(seen.slice(0, 2)).toEqual(["over", "left"]);
});

test("012 AC-1.7 expected and estimated money is hatched and labelled, on the card and in the charts", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  await expect(page.getByText(text.notYetReal, { exact: true })).toBeVisible();
  if (inLook(testInfo)) {
    await expect(card(page).getByText(text.notYetReal, { exact: true })).toBeVisible();
    const hatched = card(page).locator('[data-bar="hatched"]');
    expect(await hatched.count()).toBeGreaterThan(0);
    await expect(hatched.first()).toHaveCSS("background-image", /repeating-linear-gradient/);
  }
  await expect(
    part(page, "by-category").locator('path[data-part="estimate"]').first(),
  ).toHaveAttribute("fill", /^url\(#/);
  for (const id of ["budgets", "trend"]) {
    await expect(part(page, id).locator('[data-part="estimate"]').first()).toHaveCSS(
      "background-image",
      /repeating-linear-gradient/,
    );
  }
});

test("012 AC-3.9 the new expense's amount is on the coloured card, and saving works as before", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money/expenses/new?back=%2Fmoney", "/money/expenses/new");
  await hydrated(page);
  const panel = page.getByTestId("hero-panel");
  const amount = panel.getByLabel(text.amount);
  await expect(amount).toBeFocused();
  await expect(amount).toHaveAttribute("inputmode", "decimal");
  await expect(panel).toHaveCSS(
    "background-color",
    inLook(testInfo) ? /^rgb\((10, 78, 107|13, 90, 122)\)$/ : "rgba(0, 0, 0, 0)",
  );
  // A mistake is said on the card, under its field.
  await amount.fill("1.234");
  await page.getByText(text.foodOut, { exact: true }).click();
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await expect(panel.locator(`#${await amount.getAttribute("aria-describedby")}`)).toBeVisible();
  await amount.fill("20.50");
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/money");
  // ₪7,486.90 and ₪20.50 more.
  await expect(page.getByText("₪7,507.40").first()).toBeAttached();
});

test("012 AC-4.5 every chart's numbers are readable as text", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  for (const id of ["by-category", "must-or-nice", "budgets", "trend", "comparison"]) {
    const tables = part(page, id).getByRole("table");
    await expect(tables.first(), id).toBeAttached();
    for (const table of await tables.all()) {
      await expect(table.locator("caption")).not.toBeEmpty();
      expect(amountsIn((await table.textContent())!).length, id).toBeGreaterThan(0);
    }
  }
});

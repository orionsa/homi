import type { Browser, Page, TestInfo } from "@playwright/test";

import { todayIn } from "../../src/lib/months";
import {
  addDefaultCategories,
  addExpenseTo,
  expect,
  houseOfTwo,
  membershipOf,
  test,
  type E2eNewcomer,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";
import { isolate } from "../../src/lib/format.ts";

// Spec 002, T017: deleting a house and restoring it (US5). Each test has a
// house of its own: `newcomer` is its admin and `outsider` its adult, both in
// the project's language. Without a house, screens are in Hebrew.

const HOUSE = "בית למחיקה";

const TEXT = {
  he: {
    houseName: "שם הבית",
    typeName: "הקלדת שם הבית",
    deleteTitle: "מחיקת הבית",
    deleteButton: "מחיקת הבית",
    exportFirst: "קודם לייצא את הכסף ל־Google Sheets",
    exportTitle: "ייצוא ל־Google Sheets",
  },
  en: {
    houseName: "The house's name",
    typeName: "Type the house's name",
    deleteTitle: "Delete house",
    deleteButton: "Delete house",
    exportFirst: "Export the money to Google Sheets first",
    exportTitle: "Export to Google Sheets",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** Browsers a test opened for itself, closed after it. */
const closeAfterTest: (() => Promise<void>)[] = [];
test.afterEach(async () => {
  for (const close of closeAfterTest.splice(0)) await close();
});

async function otherPhone(
  browser: Browser,
  baseURL: string | undefined,
  testInfo: TestInfo,
  login: E2eNewcomer,
  path: string,
): Promise<Page> {
  const context = await browser.newContext({ baseURL, locale: testInfo.project.use.locale });
  closeAfterTest.push(() => context.close());
  const page = await context.newPage();
  await signInTo(page, login, path);
  return page;
}

/** The admin deletes the house from House settings, typing its name. */
async function deleteTheHouse(page: Page, text: (typeof TEXT)["he"]) {
  const section = page.getByRole("region", { name: text.deleteTitle });
  // Typed before the page's scripts run, the name is there but the button stays disabled.
  await hydrated(page);
  await section.getByLabel(text.typeName).fill(HOUSE);
  await section.getByRole("button", { name: text.deleteButton }).click();
  await page.waitForURL("**/no-house");
}

test("002 AC-5.1 delete stays disabled until the name matches", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo(HOUSE, newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/settings/house");

  const section = page.getByRole("region", { name: text.deleteTitle });
  const button = section.getByRole("button", { name: text.deleteButton });
  const field = section.getByLabel(text.typeName);
  await expect(button).toBeDisabled();
  await hydrated(page);
  for (const typed of ["בית", "בית למחיקה!", "בית  למחיקה"]) {
    await field.fill(typed);
    await expect(button).toBeDisabled();
  }
  await field.fill(HOUSE);
  await expect(button).toBeEnabled();
  expect(await membershipOf(newcomer.userId)).toMatchObject({ houseName: HOUSE });
});

test("002 AC-5.2 after deleting, members see create or join", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo(HOUSE, newcomer, outsider, languageOf(testInfo));
  const adult = await otherPhone(browser, baseURL, testInfo, outsider, "/");

  await signInTo(page, newcomer, "/settings/house");
  await deleteTheHouse(page, text);
  await expect(page.getByRole("link", { name: "יש לי קישור הזמנה" })).toBeVisible();

  // The adult's next screen: create or join, and nothing of the house (they weren't an admin).
  await adult.reload();
  await adult.waitForURL("**/no-house");
  await expect(adult.getByRole("link", { name: "יש לי קישור הזמנה" })).toBeVisible();
  await expect(adult.getByText(HOUSE)).toHaveCount(0);
  expect(await membershipOf(outsider.userId)).toBeNull();
});

test("002 AC-5.3 a former admin restores the house", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo(HOUSE, newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/settings/house");
  await deleteTheHouse(page, text);

  await page.getByRole("button", { name: `שחזור ${isolate(HOUSE)}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "שחזור", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.getByTestId("page-body").getByText(HOUSE, { exact: true })).toBeVisible();
  expect(await membershipOf(newcomer.userId)).toEqual({ houseName: HOUSE, role: "admin" });
  // The adult, who has no other house, is back too.
  expect(await membershipOf(outsider.userId)).toEqual({ houseName: HOUSE, role: "adult" });
});

test("002 AC-5.6 adults don't see Delete house", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo(HOUSE, newcomer, outsider, languageOf(testInfo));
  await signInTo(page, outsider, "/settings/house");
  await expect(page.getByLabel(text.houseName, { exact: true })).toHaveCount(1);
  await expect(page.getByRole("region", { name: text.deleteTitle })).toHaveCount(0);
  await expect(page.getByRole("button", { name: text.deleteButton })).toHaveCount(0);
});

test("011 AC-5.1 deleting a house with money offers an export first and doesn't require it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo(HOUSE, newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/settings/house");
  const section = page.getByRole("region", { name: text.deleteTitle });
  const offer = section.getByRole("link", { name: text.exportFirst });
  // Without money there's nothing to offer.
  await expect(section.getByLabel(text.typeName)).toBeVisible();
  await expect(offer).toHaveCount(0);

  await addDefaultCategories(house.houseId);
  await addExpenseTo(house.houseId, {
    paidBy: house.adminId,
    category: "supermarket",
    amount: 12_345,
    paidOn: todayIn("Asia/Jerusalem"),
  });
  await page.reload();
  // Before the typed confirmation.
  const [above, below] = [
    await offer.boundingBox(),
    await section.getByLabel(text.typeName).boundingBox(),
  ];
  expect(above!.y).toBeLessThan(below!.y);
  await offer.click();
  await page.waitForURL("**/money/export");
  await expect(page.getByRole("heading", { name: text.exportTitle })).toBeVisible();

  await page.goto("/settings/house");
  await deleteTheHouse(page, text);
  expect(await membershipOf(newcomer.userId)).toBeNull();
});

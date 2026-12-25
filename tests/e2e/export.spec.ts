import type { Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addExpenseTo,
  expect,
  houseOfTwo,
  test,
  type E2eNewcomer,
} from "./fixtures";
import { isHebrew, signInTo } from "./helpers";

// Spec 011: the export screen, with the fake Google (scripts/fake-google.ts)
// in place of the real one. Every test uses a Google account of its own,
// since the four projects share the one fake.

const TEXT = {
  he: {
    row: "ייצוא ל־Google Sheets",
    what: /לשונית לכל חודש/,
    where: /גיליון חדש ב־Google Drive שלכם/,
    access: /רק את הקבצים שהוא יוצר/,
    connect: "חיבור Google Drive",
    connectedAs: "מחובר בתור",
    notConnected: "לא מחובר",
    cancelled: /שום דבר לא נשמר/,
    nothing: /עדיין אין מה לייצא/,
    tooLong: /0026.*עד 10 שנים/,
  },
  en: {
    row: "Export to Google Sheets",
    what: /one tab for each month/,
    where: /new spreadsheet in your own Google Drive/,
    access: /only the files it creates there/,
    connect: "Connect Google Drive",
    connectedAs: "Connected as",
    notConnected: "Not connected",
    cancelled: /nothing was saved/,
    nothing: /nothing to export yet/,
    tooLong: /March 0026.*up to 10 years/,
  },
};
const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const today = () => new Date().toISOString().slice(0, 10);

/** A house of two adults, with an expense today unless `paidOn` says otherwise. */
async function moneyHouse(
  testInfo: TestInfo,
  admin: E2eNewcomer,
  adult: E2eNewcomer,
  paidOn: string | null = today(),
) {
  const house = await houseOfTwo("Export house", admin, adult, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  if (paidOn) {
    await addExpenseTo(house.houseId, {
      paidBy: house.adminId,
      category: "supermarket",
      amount: 12_345,
      paidOn,
    });
  }
  return house;
}

/** Agrees on the fake Google's screen, as an account made for this test. */
async function connect(page: Page, connectLabel: string, account: string): Promise<void> {
  await page.getByRole("link", { name: connectLabel }).click();
  await page.getByLabel("Google account").fill(account);
  await page.getByRole("button", { name: "Allow" }).click();
  await page.waitForURL("**/money/export");
}
const newAccount = () => `drive-${crypto.randomUUID()}@example.com`;

test("011 AC-1.1 the export screen says what is exported, where, and what Homi can see", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await moneyHouse(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, "/money/settings");
  await page.getByRole("link", { name: text.row }).click();
  await page.waitForURL("**/money/export");
  await expect(page.getByRole("heading", { name: text.row })).toBeVisible();
  for (const part of [text.what, text.where, text.access]) {
    await expect(page.getByText(part)).toBeVisible();
  }
  await expect(page.getByText(text.notConnected, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: text.connect })).toBeVisible();
  // Nothing sticks out on a narrow phone.
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("011 AC-1.2 after agreeing on Google's page the screen shows the connected account", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await moneyHouse(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, "/money/export");
  const account = newAccount();
  await connect(page, text.connect, account);
  await expect(page.getByText(`${text.connectedAs} ${account}`)).toBeVisible();
  await expect(page.getByRole("link", { name: text.connect })).toHaveCount(0);
});

test("011 AC-1.3 after cancelling it shows Not connected", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await moneyHouse(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, "/money/export");
  await page.getByRole("link", { name: text.connect }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForURL("**/money/export?connect=cancelled");
  await expect(page.getByText(text.notConnected, { exact: true })).toBeVisible();
  await expect(page.getByText(text.cancelled)).toBeVisible();
  await expect(page.getByRole("link", { name: text.connect })).toBeVisible();
});

test("011 AC-1.5 a house without money has nothing to export yet", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await moneyHouse(testInfo, newcomer, outsider, null);
  await signInTo(page, newcomer, "/money/export");
  await expect(page.getByText(text.nothing)).toBeVisible();
});

test("money that starts in the year 0026 is explained, not exported", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await moneyHouse(testInfo, newcomer, outsider, "0026-03-05");
  await signInTo(page, newcomer, "/money/export");
  await expect(page.getByText(text.tooLong)).toBeVisible();
});

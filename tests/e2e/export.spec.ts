import type { Page, TestInfo } from "@playwright/test";

import { todayIn } from "../../src/lib/months";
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
    access: /רק את הקבצים שהיא יוצרת/,
    connect: "חיבור Google Drive",
    connectedAs: "מחובר בתור",
    notConnected: "לא מחובר",
    cancelled: /שום דבר לא נשמר/,
    nothing: /עדיין אין מה לייצא/,
    tooLong: /0026.*עד 10 שנים/,
    exportNow: "ייצוא עכשיו",
    working: /הומי מכינה את הגיליון/,
    ready: "הגיליון שלכם מוכן.",
    open: "פתיחה ב־Google Sheets",
    failed: /הייצוא לא הצליח/,
    tryAgain: "לנסות שוב",
    name: "הומי – Export house – כספים",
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
    exportNow: "Export now",
    working: /Homi is making your spreadsheet/,
    ready: "Your spreadsheet is ready.",
    open: "Open in Google Sheets",
    failed: /The export didn't work/,
    tryAgain: "Try again",
    name: "Homi – Export house – money",
  },
};
const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const today = () => todayIn("Asia/Jerusalem");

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

/** Where playwright.config.ts starts the fake Google. */
const FAKE_GOOGLE = "http://127.0.0.1:3102";
/** How the fake answers this one account from now on. */
async function setGoogle(page: Page, account: string, mode: "ok" | "failing" | "waiting") {
  const answer = await page.request.post(`${FAKE_GOOGLE}/control`, {
    form: { account, accountMode: mode },
  });
  expect(answer.ok()).toBe(true);
}

/** A connected adult of a house with money, on the export screen. */
async function connected(page: Page, testInfo: TestInfo, admin: E2eNewcomer, adult: E2eNewcomer) {
  const text = TEXT[languageOf(testInfo)];
  await moneyHouse(testInfo, admin, adult);
  await signInTo(page, admin, "/money/export");
  const account = newAccount();
  await connect(page, text.connect, account);
  return { text, account };
}

test("011 AC-1.4 Export now ends with a link to the spreadsheet", async ({
  page,
  context,
  newcomer,
  outsider,
}, testInfo) => {
  const { text } = await connected(page, testInfo, newcomer, outsider);
  await page.getByRole("button", { name: text.exportNow }).click();
  await expect(page.getByText(text.ready)).toBeVisible({ timeout: 15_000 });
  const opened = context.waitForEvent("page");
  await page.getByRole("link", { name: text.open }).click();
  const sheet = await opened;
  await expect(sheet).toHaveTitle(text.name);
  // About, Overview and this month, with the expense in shekels.
  await expect(sheet.getByRole("heading", { level: 2 })).toHaveCount(3);
  await expect(sheet.getByText("123.45").first()).toBeVisible();
});

test("011 AC-1.6 exporting again links to the new spreadsheet", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { text } = await connected(page, testInfo, newcomer, outsider);
  await page.getByRole("button", { name: text.exportNow }).click();
  const link = page.getByRole("link", { name: text.open });
  await expect(link).toBeVisible({ timeout: 15_000 });
  const first = (await link.getAttribute("href"))!;
  await page.getByRole("button", { name: text.exportNow }).click();
  await expect(link).not.toHaveAttribute("href", first, { timeout: 15_000 });
  // The first one is still there. That it isn't in the trash, and unchanged,
  // is in tests/integration/google-export.test.ts.
  expect((await page.request.get(first)).ok()).toBe(true);
});

test("011 AC-1.7 leaving during an export and coming back shows the result", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { text, account } = await connected(page, testInfo, newcomer, outsider);
  await setGoogle(page, account, "waiting");
  await page.getByRole("button", { name: text.exportNow }).click();
  await expect(page.getByText(text.working)).toBeVisible();
  await expect(page.getByRole("button", { name: text.exportNow })).toBeDisabled();
  await page.goto("/money/settings");
  await setGoogle(page, account, "ok");
  await page.goto("/money/export");
  await expect(page.getByText(text.ready)).toBeVisible({ timeout: 15_000 });
});

test("011 AC-1.8 a failed export says so and can be tried again", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { text, account } = await connected(page, testInfo, newcomer, outsider);
  await setGoogle(page, account, "failing");
  await page.getByRole("button", { name: text.exportNow }).click();
  await expect(page.getByText(text.failed)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("link", { name: text.open })).toHaveCount(0);
  await setGoogle(page, account, "ok");
  await page.getByRole("button", { name: text.tryAgain }).click();
  await expect(page.getByText(text.ready)).toBeVisible({ timeout: 15_000 });
});

test("011 AC-1.6 money from the year 0026 stops new exports, and the earlier spreadsheet stays", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, "/money/export");
  await connect(page, text.connect, newAccount());
  await page.getByRole("button", { name: text.exportNow }).click();
  await expect(page.getByText(text.ready)).toBeVisible({ timeout: 15_000 });
  await addExpenseTo(house.houseId, {
    paidBy: house.adminId,
    category: "supermarket",
    amount: 100,
    paidOn: "0026-03-05",
  });
  await page.goto("/money/export");
  await expect(page.getByText(text.tooLong)).toBeVisible();
  await expect(page.getByRole("link", { name: text.open })).toBeVisible();
  await expect(page.getByRole("button", { name: text.exportNow })).toHaveCount(0);
});

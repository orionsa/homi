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
import { hydrated, isHebrew, signInTo } from "./helpers";
import { letCopyNightPass, runJob, sealedAccessOf } from "./notifications-browser";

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
    againKept: /הומי תעדכן אותו במקום/,
    keep: "לעדכן את הגיליון הזה תמיד",
    everyNight: /מתעדכן כל לילה/,
    worked: /העדכון האחרון היה ב־\d\d\/\d\d\/\d{4} בשעה \d\d:\d\d, והוא הצליח/,
    updateFailed: /העדכון האחרון לא הצליח/,
    missing: /הומי לא מוצאת את הגיליון/,
    accessLost: /Google כבר לא נותן להומי גישה/,
    disconnect: "ניתוק Google Drive",
    disconnectText: /הגיליונות שלכם יישארו/,
    confirm: "ניתוק",
    cancel: "ביטול",
    copyFailed: "לא הצלחנו לעדכן את הגיליון שלך מהומי",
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
    againKept: /Homi keeps that one up to date instead/,
    keep: "Keep this spreadsheet up to date",
    everyNight: /refreshed every night/,
    worked: /Last updated on \d\d\/\d\d\/\d{4} at \d\d:\d\d\. It worked/,
    updateFailed: /The last update didn't work/,
    missing: /Homi can't find your last spreadsheet/,
    accessLost: /Google no longer lets Homi/,
    disconnect: "Disconnect Google Drive",
    disconnectText: /Your spreadsheets stay in your Drive/,
    confirm: "Disconnect",
    cancel: "Cancel",
    copyFailed: "Your Homi spreadsheet couldn't be updated",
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
  const house = await moneyHouse(testInfo, admin, adult);
  await signInTo(page, admin, "/money/export");
  const account = newAccount();
  await connect(page, text.connect, account);
  return { text, account, house };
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

/** The same, with a spreadsheet that's kept up to date. */
async function kept(page: Page, testInfo: TestInfo, admin: E2eNewcomer, adult: E2eNewcomer) {
  const all = await connected(page, testInfo, admin, adult);
  await page.getByRole("button", { name: all.text.exportNow }).click();
  await expect(page.getByText(all.text.ready)).toBeVisible({ timeout: 15_000 });
  const keep = page.getByRole("checkbox", { name: all.text.keep });
  await expect(keep).not.toBeChecked();
  await hydrated(page);
  await keep.click();
  await expect(page.getByText(all.text.everyNight)).toBeVisible();
  // Saved, not only drawn.
  await expect(async () => {
    await page.reload();
    await expect(keep).toBeChecked({ timeout: 1_000 });
  }).toPass();
  return { ...all, keep };
}
/** A night passes and the job runs, until the screen says `text`. */
async function nightUntil(page: Page, baseURL: string, memberId: string, text: string | RegExp) {
  await letCopyNightPass(memberId);
  await runJob(baseURL, "google-sheets-refresh");
  // Another project's run of the job may be the one refreshing it.
  await expect(async () => {
    await page.goto("/money/export");
    await expect(page.getByText(text)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
}

test("011 AC-3.1 turning on Keep it up to date says it is refreshed every night", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  await kept(page, testInfo, newcomer, outsider);
});

test("011 AC-3.9 a new export takes Keep it up to date over, and the screen says so first", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { text, keep } = await kept(page, testInfo, newcomer, outsider);
  await expect(page.getByText(text.againKept)).toBeVisible();
  const link = page.getByRole("link", { name: text.open });
  const first = (await link.getAttribute("href"))!;
  await page.getByRole("button", { name: text.exportNow }).click();
  await expect(link).not.toHaveAttribute("href", first, { timeout: 15_000 });
  await expect(keep).toBeChecked();
});

test("011 AC-3.5 turning it off keeps the link", async ({ page, newcomer, outsider }, testInfo) => {
  const { text, keep } = await kept(page, testInfo, newcomer, outsider);
  await hydrated(page);
  await keep.click();
  await expect(page.getByText(text.everyNight)).toHaveCount(0);
  await expect(async () => {
    await page.reload();
    await expect(keep).not.toBeChecked({ timeout: 1_000 });
  }).toPass();
  await expect(page.getByRole("link", { name: text.open })).toBeVisible();
});

test("011 AC-3.7 the screen shows the link, the last update and whether it worked", async ({
  page,
  newcomer,
  outsider,
  baseURL,
}, testInfo) => {
  const { text, account, house, keep } = await kept(page, testInfo, newcomer, outsider);
  await expect(page.getByText(text.worked)).toBeVisible();
  const link = page.getByRole("link", { name: text.open });
  const address = (await link.getAttribute("href"))!;

  await setGoogle(page, account, "failing");
  await nightUntil(page, baseURL!, house.adminId, text.updateFailed);
  await expect(keep).toBeChecked();
  await expect(page.getByText(text.worked)).toHaveCount(0);

  // The next night works, in the same spreadsheet.
  await setGoogle(page, account, "ok");
  await addExpenseTo(house.houseId, {
    paidBy: house.adminId,
    category: "supermarket",
    amount: 98_765,
    paidOn: today(),
  });
  await nightUntil(page, baseURL!, house.adminId, text.worked);
  await expect(link).toHaveAttribute("href", address);
  await page.goto(address);
  await expect(page.getByText("987.65").first()).toBeVisible();
});

test("011 AC-4.1 the notification opens the screen, which explains and offers Export now", async ({
  page,
  newcomer,
  outsider,
  baseURL,
}, testInfo) => {
  const { text, house, keep } = await kept(page, testInfo, newcomer, outsider);
  const address = await page.getByRole("link", { name: text.open }).getAttribute("href");
  await page.request.post(`${FAKE_GOOGLE}/control`, {
    form: { trash: address!.split("/").at(-1)! },
  });
  await nightUntil(page, baseURL!, house.adminId, text.missing);

  await page.goto("/notifications");
  await page.getByText(text.copyFailed).click();
  await page.waitForURL("**/money/export?**");
  await expect(page.getByText(text.missing)).toBeVisible();
  await expect(keep).toHaveCount(0);
  await expect(page.getByRole("link", { name: text.open })).toHaveCount(0);
  await page.getByRole("button", { name: text.exportNow }).click();
  await expect(page.getByText(text.ready)).toBeVisible({ timeout: 15_000 });
  await expect(keep).not.toBeChecked();
});

test("011 AC-4.2 after access is withdrawn the screen offers Connect Google Drive", async ({
  page,
  newcomer,
  outsider,
  baseURL,
}, testInfo) => {
  const { text, account, house } = await kept(page, testInfo, newcomer, outsider);
  await page.request.post(`${FAKE_GOOGLE}/control`, { form: { withdraw: account } });
  await nightUntil(page, baseURL!, house.adminId, text.accessLost);
  await expect(page.getByText(text.notConnected, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: text.connect })).toBeVisible();
  await page.goto("/notifications");
  await expect(page.getByText(text.copyFailed)).toBeVisible();
});

test("011 AC-6.5 disconnecting asks first, forgets the access and leaves the spreadsheets", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { text, account, keep } = await kept(page, testInfo, newcomer, outsider);
  const address = (await page.getByRole("link", { name: text.open }).getAttribute("href"))!;
  await hydrated(page);
  const button = page.getByRole("button", { name: text.disconnect });
  const dialog = page.getByRole("alertdialog");
  await button.click();
  await expect(dialog.getByText(text.disconnectText)).toBeVisible();
  await dialog.getByRole("button", { name: text.cancel, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(`${text.connectedAs} ${account}`)).toBeVisible();

  await button.click();
  await dialog.getByRole("button", { name: text.confirm, exact: true }).click();
  await expect(page.getByText(text.notConnected, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: text.connect })).toBeVisible();
  await expect(keep).toHaveCount(0);
  expect((await page.request.get(address)).ok()).toBe(true);
});

test("011 AC-6.1 another house's adult, a login without a house and a visitor see nothing of an export", async ({
  page,
  browser,
  baseURL,
  member,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await moneyHouse(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, "/money/export");
  const account = newAccount();
  await connect(page, text.connect, account);
  await page.getByRole("button", { name: text.exportNow }).click();
  const link = page.getByRole("link", { name: text.open });
  await expect(link).toBeVisible({ timeout: 15_000 });
  const address = (await link.getAttribute("href"))!;

  // An adult of another house: their own screen, not connected.
  const other = await browser.newContext({ baseURL, locale: testInfo.project.use.locale });
  try {
    const theirs = await other.newPage();
    // Signed out, the way in is signing in.
    await theirs.goto("/money/export");
    await expect(theirs).toHaveURL(/\/sign-in\?next=/);
    await signInTo(theirs, member, "/money/export");
    await expect(theirs.getByText(text.notConnected, { exact: true })).toBeVisible();
    const html = await theirs.content();
    for (const secret of [account, address]) expect(html).not.toContain(secret);
    await expect(theirs.getByRole("link", { name: text.open })).toHaveCount(0);
  } finally {
    await other.close();
  }
});

test("011 AC-6.1 without a house there is no export screen", async ({ page, newcomer }) => {
  await signInTo(page, newcomer, "/money/export", "/no-house");
  await expect(page).toHaveURL(/\/no-house/);
});

test("011 AC-6.6 the stored access is in nothing the browser gets", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const answers: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.url().startsWith(FAKE_GOOGLE)) return;
    const headers = JSON.stringify(response.headers());
    // A redirect, or a page left meanwhile, has no body to read. WebKit can
    // wait for such a body for ever, so each gets five seconds.
    answers.push(
      Promise.race([
        response.text().then(
          (body) => headers + body,
          () => headers,
        ),
        new Promise<string>((resolve) => setTimeout(() => resolve(headers), 5_000)),
      ]),
    );
  });
  const { text, house } = await kept(page, testInfo, newcomer, outsider);
  await page.goto("/money/settings");
  await page.goto("/profile");
  await page.goto("/money/export");
  await expect(page.getByRole("link", { name: text.open })).toBeVisible();

  const all = (await Promise.all(answers)).join("\n");
  // The screen itself was among them.
  expect(all).toContain(text.keep);
  expect(all).not.toMatch(/fake-(refresh|access)-/);
  const sealed = await sealedAccessOf(house.adminId);
  for (const encoding of ["hex", "base64", "base64url"] as const) {
    expect(all).not.toContain(sealed.toString(encoding));
  }
  // Nor in what the browser keeps.
  const kepts = JSON.stringify(await page.context().storageState());
  expect(kepts).not.toMatch(/fake-(refresh|access)-/);
});

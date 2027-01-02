import type { Page, TestInfo } from "@playwright/test";

import { expect, houseOfTwo, test, type E2eNewcomer } from "./fixtures";
import { axeViolations } from "./gallery-checks";
import { clearCookiesKeepingDesign, isHebrew, signInTo } from "./helpers";

// Spec 015: importing from Google Sheets, with the fake Google
// (scripts/fake-google.ts) in place of the real one. Every test uses a
// spreadsheet and a Google account of its own, since the four projects share
// the one fake.

const TEXT = {
  he: {
    row: "ייבוא מ־Google Sheets",
    readsOnly: /רק קוראת את הגיליון, ואף פעם לא משנה/,
    choose: "בחירת גיליון",
    chooseAnother: "בחירת גיליון אחר",
    cancelled: /לא נבחר גיליון/,
    again: /הגישה של הומי לגיליון הסתיימה/,
    hidden: /\(מוסתרת\)/,
    ended: /Google כבר לא נותן להומי/,
    gone: /הוא נמחק/,
    unavailable: /Google לא ענה/,
    tryAgain: "לנסות שוב",
    leave: "יציאה מהייבוא",
    exportRow: "ייצוא ל־Google Sheets",
    connectDrive: "חיבור Google Drive",
    connectedAs: "מחובר בתור",
    notConnected: "לא מחובר",
  },
  en: {
    row: "Import from Google Sheets",
    readsOnly: /only reads the spreadsheet\. It never changes it/,
    choose: "Choose a spreadsheet",
    chooseAnother: "Choose another spreadsheet",
    cancelled: /No spreadsheet was chosen/,
    again: /access to the spreadsheet is over/,
    hidden: /\(hidden\)/,
    ended: /Google no longer lets Homi read it/,
    gone: /It was deleted/,
    unavailable: /Google didn't answer/,
    tryAgain: "Try again",
    leave: "Leave the import",
    exportRow: "Export to Google Sheets",
    connectDrive: "Connect Google Drive",
    connectedAs: "Connected as",
    notConnected: "Not connected",
  },
};
const textOf = (testInfo: TestInfo) => TEXT[isHebrew(testInfo.project.use.locale) ? "he" : "en"];
const NEW = "**/money/import/new";

/** Where the browser tests' fake Google listens (playwright.config.ts). */
const FAKE_GOOGLE = "http://127.0.0.1:3102";
async function inGoogle(page: Page, form: Record<string, string>): Promise<void> {
  expect((await page.request.post(`${FAKE_GOOGLE}/control`, { form })).ok()).toBe(true);
}

/** A spreadsheet the person made: two months, and a hidden tab. */
async function addSheet(page: Page) {
  const id = crypto.randomUUID();
  const sheet = { title: `Old money ${id}`, account: `sheets-${id}@example.com` };
  await inGoogle(page, { sample: "1", ...sheet });
  return sheet;
}

const house = (testInfo: TestInfo, admin: E2eNewcomer, adult: E2eNewcomer) =>
  houseOfTwo("Import house", admin, adult, isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** Chooses it on the fake Google's page, starting from a button or link of Homi's. */
async function choose(page: Page, label: string, title: string): Promise<void> {
  await page.getByRole("link", { name: label, exact: true }).click();
  await page.getByLabel(title).check();
  await page.getByRole("button", { name: "Choose" }).click();
  await page.waitForURL(NEW);
}

test("015 AC-1.1 the adult chooses one spreadsheet on Google's page and Homi shows its tabs", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  await house(testInfo, newcomer, outsider);
  const sheet = await addSheet(page);
  await signInTo(page, newcomer, "/money/settings");
  await page.getByRole("link", { name: text.row }).click();
  await page.waitForURL("**/money/import");
  await expect(page.getByText(text.readsOnly)).toBeVisible();

  // Cancelled: back where it started, which says so.
  await page.getByRole("link", { name: text.choose, exact: true }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForURL("**/money/import?connect=cancelled");
  await expect(page.getByText(text.cancelled)).toBeVisible();

  await choose(page, text.choose, sheet.title);
  await expect(page.getByRole("heading", { name: sheet.title })).toBeVisible();
  for (const tab of ["January 2026", "February 2026"]) {
    await expect(page.getByText(tab, { exact: true })).toBeVisible();
  }
  await expect(page.getByText(text.hidden)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  // Nothing sticks out on a narrow phone.
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  // The export isn't connected by it.
  await page.goto("/money/export");
  await expect(page.getByText(text.notConnected, { exact: true })).toBeVisible();
});

test("015 AC-1.1 choosing works beside a connected export, which stays as it was", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  await house(testInfo, newcomer, outsider);
  const sheet = await addSheet(page);
  await signInTo(page, newcomer, "/money/export");
  await page.getByRole("link", { name: text.connectDrive }).click();
  await page.getByLabel("Google account").fill(sheet.account);
  await page.getByRole("button", { name: "Allow" }).click();
  await page.waitForURL("**/money/export");
  const connected = page.getByText(text.connectedAs).filter({ hasText: sheet.account });
  await expect(connected).toBeVisible();

  await page.goto("/money/import");
  await choose(page, text.choose, sheet.title);
  await expect(page.getByRole("heading", { name: sheet.title })).toBeVisible();
  await page.goto("/money/export");
  await expect(connected).toBeVisible();
});

test("015 AC-7.3 ended access and a deleted file say so and offer to choose again", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  await house(testInfo, newcomer, outsider);
  const [first, second] = [await addSheet(page), await addSheet(page)];
  await signInTo(page, newcomer, "/money/import");
  await choose(page, text.choose, first.title);

  await inGoogle(page, { withdraw: first.account });
  await page.reload();
  await expect(page.getByText(text.ended)).toBeVisible();

  await choose(page, text.chooseAnother, second.title);
  await expect(page.getByRole("heading", { name: second.title })).toBeVisible();
  // Google doesn't answer for a while, and then it does.
  await inGoogle(page, { account: second.account, accountMode: "failing" });
  await page.reload();
  await expect(page.getByText(text.unavailable)).toBeVisible();
  await inGoogle(page, { account: second.account, accountMode: "ok" });
  await page.getByRole("link", { name: text.tryAgain }).click();
  await expect(page.getByRole("heading", { name: second.title })).toBeVisible();

  await inGoogle(page, { remove: second.title });
  await page.reload();
  await expect(page.getByText(text.gone)).toBeVisible();
  await expect(page.getByRole("link", { name: text.chooseAnother })).toBeVisible();

  // Leaving forgets the access: the steps need a new choice.
  await page.getByRole("button", { name: text.leave }).click();
  await page.waitForURL("**/money/import");
  expect((await page.context().cookies()).map(({ name }) => name)).not.toContain(
    "homi-import-visit",
  );
  await page.goto("/money/import/new");
  await page.waitForURL("**/money/import?connect=again");
  await expect(page.getByText(text.again)).toBeVisible();
});

test("015 AC-7.1 another member's access doesn't open the import's pages", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  await house(testInfo, newcomer, outsider);
  const sheet = await addSheet(page);
  await signInTo(page, newcomer, "/money/import");
  await choose(page, text.choose, sheet.title);
  const access = (await page.context().cookies()).find(({ name }) => name === "homi-import-visit")!;
  // Out of reach of any script, and sent nowhere but to the import.
  expect(access).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/money/import" });

  // The other adult of the house signs in on the same browser.
  await clearCookiesKeepingDesign(page.context());
  await page.context().addCookies([access]);
  await signInTo(page, outsider, "/money/import/new", "/money/import");
  await page.waitForURL("**/money/import?connect=again");
  await expect(page.getByText(sheet.title)).toHaveCount(0);

  // And signed out, there's no import at all.
  await clearCookiesKeepingDesign(page.context());
  await page.goto("/money/import/new");
  await page.waitForURL("**/sign-in?next=*");
});

import type { TestInfo } from "@playwright/test";

import { expect, houseOfTwo, test, type E2eNewcomer } from "./fixtures";
import { isHebrew, signInTo } from "./helpers";

// Spec 013: Profile → Google Calendar, with the fake Google
// (scripts/fake-google.ts) in place of the real one. Every test uses a Google
// account of its own, since the four projects share the one fake.

const TEXT = {
  he: {
    title: "סנכרון ל־Google Calendar",
    open: "הגדרות Google Calendar",
    what: /הפגישות שאישרתם והאירועים שאתם משתתפים בהם/,
    where: /יומן חדש בשם "Homi", בחשבון Google שלכם/,
    access: /לא יכולה לראות את היומנים האחרים/,
    changes: /את השינויים עושים בהומי/,
    connect: "חיבור Google Calendar",
    connectedAs: "מחובר בתור",
    notConnected: "לא מחובר",
    cancelled: /שום דבר לא נשמר/,
  },
  en: {
    title: "Google Calendar",
    open: "Google Calendar settings",
    what: /appointments you've accepted and the events you take part in/,
    where: /new calendar called "Homi", in your own Google account/,
    access: /can't see your other calendars/,
    changes: /Make changes in Homi/,
    connect: "Connect Google Calendar",
    connectedAs: "Connected as",
    notConnected: "Not connected",
    cancelled: /nothing was saved/,
  },
};
const PAGE = "/profile/google-calendar";

/** A house of two adults in the project's language, and that language's texts. */
async function house(testInfo: TestInfo, admin: E2eNewcomer, adult: E2eNewcomer) {
  const language = isHebrew(testInfo.project.use.locale) ? "he" : "en";
  await houseOfTwo("Calendar house", admin, adult, language);
  return TEXT[language];
}

test("013 AC-1.1 the screen says what will appear, where, that Homi can't see other calendars, and that changes are made in Homi", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, "/profile");
  await page.getByRole("link", { name: text.open }).click();
  await page.waitForURL(`**${PAGE}`);
  await expect(page.getByRole("heading", { name: text.title, exact: true })).toBeVisible();
  for (const part of [text.what, text.where, text.access, text.changes]) {
    await expect(page.getByText(part)).toBeVisible();
  }
  await expect(page.getByText(text.notConnected, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: text.connect })).toBeVisible();
  // Nothing sticks out on a narrow phone.
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("013 AC-1.2 after agreeing on Google's page the screen shows the connected account", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, PAGE);
  await page.getByRole("link", { name: text.connect }).click();
  // Google asks for the calendar's permission only (AC-6.4).
  await expect(page.getByLabel("Calendars Homi creates in Google Calendar")).toBeChecked();
  await expect(page.getByLabel("Files Homi creates in Google Drive")).toHaveCount(0);
  const account = `calendar-${crypto.randomUUID()}@example.com`;
  await page.getByLabel("Google account").fill(account);
  await page.getByRole("button", { name: "Allow" }).click();
  await page.waitForURL(`**${PAGE}`);
  const shown = page.getByText(`${text.connectedAs} ${account}`);
  await expect(shown).toBeVisible();
  // An address longer than a narrow phone stays inside its card.
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await shown.evaluate((line) => line.scrollWidth <= line.clientWidth)).toBe(true);
  const card = (await page.getByRole("region").filter({ has: shown }).boundingBox())!;
  const line = (await shown.boundingBox())!;
  expect(line.x).toBeGreaterThan(card.x);
  expect(line.x + line.width).toBeLessThan(card.x + card.width);
  await expect(page.getByRole("link", { name: text.connect })).toHaveCount(0);
});

test("013 AC-1.3 after cancelling it shows Not connected, and connecting can be tried again", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, PAGE);
  await page.getByRole("link", { name: text.connect }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForURL(`**${PAGE}?connect=cancelled`);
  await expect(page.getByText(text.notConnected, { exact: true })).toBeVisible();
  await expect(page.getByText(text.cancelled)).toBeVisible();

  await page.getByRole("link", { name: text.connect }).click();
  await page.getByLabel("Google account").fill(`calendar-${crypto.randomUUID()}@example.com`);
  await page.getByRole("button", { name: "Allow" }).click();
  await page.waitForURL(`**${PAGE}`);
  await expect(page.getByText(text.connectedAs)).toBeVisible();
  await expect(page.getByText(text.cancelled)).toHaveCount(0);
});

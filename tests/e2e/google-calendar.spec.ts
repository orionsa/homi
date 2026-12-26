import type { Page, TestInfo } from "@playwright/test";

import { addTaskTo, expect, houseOfTwo, test, type E2eNewcomer } from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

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
    first: /הומי מוסיפה את הפגישות והאירועים/,
    worked: /העדכון האחרון היה ב־\d\d\/\d\d\/\d{4} בשעה \d\d:\d\d, והוא הצליח/,
    failing: /לא מצליחה לעדכן את Google Calendar מאז \d\d\/\d\d\/\d{4} בשעה \d\d:\d\d/,
    markDone: /^סימון כבוצע/,
    stopped: "ה־Google Calendar שלך הפסיק להתעדכן",
    calendarGone: /היומן "Homi" נמחק/,
    startAgain: "להתחיל מחדש",
    disconnect: "ניתוק Google Calendar",
    willRemove: /הומי תמחק את היומן "Homi".*כל מה שהוספתם אליו/,
    confirm: "ניתוק",
    byHand: /מחקו אותו בעצמכם ב־Google Calendar/,
    leave: "עזיבת הבית",
    leaveConfirm: "עזיבה",
    deleteHouse: "מחיקת הבית",
    typeName: "הקלדת שם הבית",
    accessLost: /Google כבר לא נותן להומי גישה ליומן/,
    notFound: "הדף לא נמצא",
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
    first: /Homi is adding your appointments and events/,
    worked: /Last updated on \d\d\/\d\d\/\d{4} at \d\d:\d\d\. It worked/,
    failing: /hasn't been able to update Google Calendar since \d\d\/\d\d\/\d{4} at \d\d:\d\d/,
    markDone: /^Mark done$/,
    stopped: "Your Google Calendar stopped updating",
    calendarGone: /The "Homi" calendar was deleted/,
    startAgain: "Start again",
    disconnect: "Disconnect Google Calendar",
    willRemove: /Homi removes the "Homi" calendar.*anything you added to it/,
    confirm: "Disconnect",
    byHand: /delete it yourself in Google Calendar/,
    leave: "Leave house",
    leaveConfirm: "Leave",
    deleteHouse: "Delete house",
    typeName: "Type the house's name",
    accessLost: /Google no longer lets Homi into your calendar/,
    notFound: "Page not found",
  },
};
const PAGE = "/profile/google-calendar";

/** A house of two adults in the project's language, and that language's texts. */
async function house(testInfo: TestInfo, admin: E2eNewcomer, adult: E2eNewcomer) {
  const language = isHebrew(testInfo.project.use.locale) ? "he" : "en";
  const { houseId, adminId } = await houseOfTwo("Calendar house", admin, adult, language);
  return { ...TEXT[language], houseId, adminId };
}

/** Where playwright.config.ts starts the fake Google. */
const FAKE_GOOGLE = "http://127.0.0.1:3102";
/** What a person does in Google, or how the fake answers from now on. */
async function inGoogle(page: Page, form: Record<string, string>) {
  expect((await page.request.post(`${FAKE_GOOGLE}/control`, { form })).ok()).toBe(true);
}
/** The fake's own page about each of this account's calendars, entries included. */
async function calendarsOf(page: Page, account: string): Promise<string[]> {
  const shown = await (await page.request.get(FAKE_GOOGLE)).text();
  return shown.split("<li>Homi (").filter((part) => part.startsWith(`${account},`));
}

/** Agrees on the fake Google's screen, as an account made for this test. */
async function connect(page: Page, label: string, mode?: "waiting"): Promise<string> {
  const account = `calendar-${crypto.randomUUID()}@example.com`;
  if (mode) await inGoogle(page, { account, accountMode: mode });
  await page.getByRole("link", { name: label }).click();
  await page.getByLabel("Google account").fill(account);
  await page.getByRole("button", { name: "Allow" }).click();
  await page.waitForURL(`**${PAGE}`);
  return account;
}
/** A change in Homi: the appointment is marked done, which its entry follows. */
async function markDone(page: Page, id: string, label: RegExp) {
  await page.goto(`/tasks/${id}`);
  await hydrated(page);
  const button = page.getByRole("button", { name: label });
  await button.click();
  await expect(button).toHaveCount(0);
}
/** The screen shows it once the sync after the answer is over. */
const showsSoon = (page: Page, text: RegExp) =>
  expect(async () => {
    await page.goto(PAGE);
    await expect(page.getByText(text)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
/** An accepted appointment of the admin's, tomorrow. */
const appointmentFor = ({ houseId, adminId }: { houseId: string; adminId: string }) =>
  addTaskTo(houseId, {
    title: "Dentist",
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    status: "accepted",
    assigneeId: adminId,
  });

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

test("013 AC-1.2 013 AC-1.6 connecting ends with the account on the screen, when it was last updated, and one Homi calendar in Google", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  await appointmentFor(text);
  await signInTo(page, newcomer, PAGE);
  const account = await connect(page, text.connect);
  await expect(page.getByText(`${text.connectedAs} ${account}`)).toBeVisible();
  // The screen finds out by itself.
  await expect(page.getByText(text.worked)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(text.first)).toHaveCount(0);
  const calendars = await calendarsOf(page, account);
  expect(calendars).toHaveLength(1);
  expect(calendars[0]).toContain("Dentist");
});

test("013 AC-1.5 the screen says it's working, and leaving doesn't stop the first sync", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, PAGE);
  const account = await connect(page, text.connect, "waiting");
  await expect(page.getByText(text.first)).toBeVisible();
  await page.goto("/tasks");
  await inGoogle(page, { account, accountMode: "ok" });
  await expect.poll(() => calendarsOf(page, account), { timeout: 20_000 }).toHaveLength(1);
  await page.goto(PAGE);
  await expect(page.getByText(text.worked)).toBeVisible({ timeout: 20_000 });
});

test("013 AC-2.6 an entry's link opens it for a member, asks a signed-out person to sign in, and is not found for another house", async ({
  page,
  browser,
  member,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  const id = await appointmentFor(text);
  await signInTo(page, newcomer, PAGE);
  const account = await connect(page, text.connect);
  await expect(page.getByText(text.worked)).toBeVisible({ timeout: 20_000 });
  const [calendar] = await calendarsOf(page, account);
  const link = /https?:\/\/\S+\/tasks\/[0-9a-f-]+/.exec(calendar!)![0];
  expect(link).toContain(id);

  await page.goto(link);
  await expect(page.getByText("Dentist").first()).toBeVisible();

  const { locale } = testInfo.project.use;
  const visitor = await browser.newContext({ locale });
  const elsewhere = await browser.newContext({ locale });
  try {
    const signedOut = await visitor.newPage();
    await signedOut.goto(link);
    await signedOut.waitForURL("**/sign-in?**");
    const other = await elsewhere.newPage();
    await signInTo(other, member, new URL(link).pathname);
    await expect(other.getByText("Dentist")).toHaveCount(0);
    await expect(other.getByRole("heading", { name: text.notFound })).toBeVisible();
  } finally {
    await visitor.close();
    await elsewhere.close();
  }
});

test("013 AC-5.3 while Google can't be reached saving works, and the screen says since when and that Homi keeps trying", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  const id = await appointmentFor(text);
  await signInTo(page, newcomer, PAGE);
  const account = await connect(page, text.connect);
  await expect(page.getByText(text.worked)).toBeVisible({ timeout: 20_000 });

  await inGoogle(page, { account, accountMode: "failing" });
  await markDone(page, id, text.markDone);
  await showsSoon(page, text.failing);
});

test("013 AC-5.1 after the Homi calendar is deleted a notification opens the screen, which offers to start again", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  const id = await appointmentFor(text);
  await signInTo(page, newcomer, PAGE);
  const account = await connect(page, text.connect);
  await expect(page.getByText(text.worked)).toBeVisible({ timeout: 20_000 });
  const [calendar] = await calendarsOf(page, account);
  await inGoogle(page, {
    deleteCalendar: /name="deleteCalendar" value="([^"]+)"/.exec(calendar!)![1]!,
  });
  await markDone(page, id, text.markDone);
  await showsSoon(page, text.calendarGone);

  await page.goto("/notifications");
  await page.getByText(text.stopped).click();
  await page.waitForURL(`**${PAGE}?**`);
  await expect(page.getByText(text.calendarGone)).toBeVisible();
  await page.getByRole("link", { name: text.startAgain }).click();
  await page.getByLabel("Google account").fill(account);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByText(text.worked)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(text.calendarGone)).toHaveCount(0);
  const again = await calendarsOf(page, account);
  expect(again).toHaveLength(1);
  expect(again[0]).toContain("Dentist");
});

test("013 AC-5.2 after access is withdrawn the screen says so and offers Connect Google Calendar", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  const id = await appointmentFor(text);
  await signInTo(page, newcomer, PAGE);
  const account = await connect(page, text.connect);
  await expect(page.getByText(text.worked)).toBeVisible({ timeout: 20_000 });
  await inGoogle(page, { withdraw: account });
  await markDone(page, id, text.markDone);
  await showsSoon(page, text.accessLost);
  await expect(page.getByText(text.notConnected, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: text.connect })).toBeVisible();
  await page.goto("/notifications");
  await expect(page.getByText(text.stopped)).toBeVisible();
});

test("013 AC-6.1 disconnecting asks, removes the Homi calendar, stops syncing and forgets the access", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  await appointmentFor(text);
  await signInTo(page, newcomer, PAGE);
  const account = await connect(page, text.connect);
  await expect(page.getByText(text.worked)).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: text.disconnect }).click();
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(dialog.getByText(text.willRemove)).toBeVisible();
  await dialog.getByRole("button", { name: text.confirm, exact: true }).click();
  await expect(page.getByText(text.notConnected, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: text.connect })).toBeVisible();
  await expect.poll(() => calendarsOf(page, account), { timeout: 20_000 }).toEqual([]);
  // The screen finds out by itself, and has nothing more to say.
  await expect(page.locator('[data-testid="page-body"] [role="status"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  await expect(page.getByText(text.byHand)).toHaveCount(0);
});

test("013 AC-6.3 while Google can't be reached disconnecting works at once, and the screen says the calendar may have to be deleted by hand", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, PAGE);
  const account = await connect(page, text.connect);
  await expect(page.getByText(text.worked)).toBeVisible({ timeout: 20_000 });
  await inGoogle(page, { account, accountMode: "failing" });
  await page.getByRole("button", { name: text.disconnect }).click();
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await dialog.getByRole("button", { name: text.confirm, exact: true }).click();
  await expect(page.getByText(text.notConnected, { exact: true })).toBeVisible();
  await expect(page.getByText(text.byHand)).toBeVisible({ timeout: 30_000 });
});

test("013 AC-6.2 leaving, and deleting the house, take the Homi calendar out of Google", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  const { locale } = testInfo.project.use;
  const elsewhere = await browser.newContext({ locale });
  try {
    const adults = await elsewhere.newPage();
    await signInTo(adults, outsider, PAGE);
    const theirs = await connect(adults, text.connect);
    await expect(adults.getByText(text.worked)).toBeVisible({ timeout: 20_000 });
    await signInTo(page, newcomer, PAGE);
    const admins = await connect(page, text.connect);
    await expect(page.getByText(text.worked)).toBeVisible({ timeout: 20_000 });

    await adults.goto("/profile");
    await hydrated(adults);
    await adults.getByRole("button", { name: text.leave }).click();
    await adults
      .getByRole("alertdialog")
      .getByRole("button", { name: text.leaveConfirm, exact: true })
      .click();
    await adults.waitForURL("**/no-house");
    await expect.poll(() => calendarsOf(page, theirs), { timeout: 20_000 }).toEqual([]);
    expect(await calendarsOf(page, admins)).toHaveLength(1);

    await page.goto("/settings/house");
    await hydrated(page);
    const section = page.getByRole("region", { name: text.deleteHouse });
    await section.getByLabel(text.typeName).fill("Calendar house");
    await section.getByRole("button", { name: text.deleteHouse }).click();
    await page.waitForURL("**/no-house");
    await expect.poll(() => calendarsOf(page, admins), { timeout: 20_000 }).toEqual([]);
  } finally {
    await elsewhere.close();
  }
});

test("013 AC-6.6 013 AC-6.7 a housemate and another house see only their own state, and no page holds the access", async ({
  page,
  browser,
  member,
  newcomer,
  outsider,
}, testInfo) => {
  const text = await house(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, PAGE);
  const account = await connect(page, text.connect);
  await expect(page.getByText(text.worked)).toBeVisible({ timeout: 20_000 });
  // What the browser got, the data behind the page included.
  const own = await (await page.request.get(PAGE)).text();
  expect(own).toContain(account);
  expect(own).not.toMatch(/fake-(refresh|access|code)-/);

  for (const login of [outsider, member]) {
    const context = await browser.newContext({ locale: testInfo.project.use.locale });
    try {
      const theirs = await context.newPage();
      await signInTo(theirs, login, PAGE);
      await expect(theirs.locator('a[href="/google/connect?for=calendar"]')).toBeVisible();
      expect(await (await theirs.request.get(PAGE)).text()).not.toContain(account);
    } finally {
      await context.close();
    }
  }
  expect(await calendarsOf(page, account)).toHaveLength(1);
});

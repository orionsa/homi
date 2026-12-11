import type { Browser, Page, TestInfo } from "@playwright/test";

import {
  createNewcomer,
  expect,
  houseOfTwo,
  membershipOf,
  removeNewcomer,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { goTo, isHebrew, signInTo } from "./helpers";

// Spec 002, T015: the members screens and leaving a house (US3). Each test has
// a house of its own: `newcomer` is its admin and `outsider` its adult, both
// in the project's language. The adult uses a browser of their own.

const TEXT = {
  he: {
    members: "בני הבית",
    admin: "מנהל/ת",
    adult: "מבוגר/ת",
    kid: "ילד/ה",
    addKid: "הוספת ילד/ה",
    createInvite: "יצירת קישור הזמנה",
    copy: "העתקת הקישור",
    pendingNone: "אין קישורים שמחכים לשימוש.",
    madeBy: (name: string) => `נוצר על ידי ${name}`,
    cancelInvite: "ביטול הקישור",
    kidName: "שם",
    birthDate: "תאריך לידה (לא חובה)",
    add: "הוספה",
    save: "שמירה",
    makeAdmin: "הפיכה למנהל/ת",
    makeAdult: "הפיכה למבוגר/ת",
    remove: "הסרה מהבית",
    removeConfirm: "הסרה",
    leave: "עזיבת הבית",
    leaveConfirm: "עזיבה",
    lastAdmin: "קודם צריך להפוך מבוגר/ת אחר/ת למנהל/ת.",
    notFound: "הדף לא נמצא",
  },
  en: {
    members: "Members",
    admin: "Admin",
    adult: "Adult",
    kid: "Kid",
    addKid: "Add a kid",
    createInvite: "Create an invite link",
    copy: "Copy link",
    pendingNone: "No links are waiting to be used.",
    madeBy: (name: string) => `Made by ${name}`,
    cancelInvite: "Cancel link",
    kidName: "Name",
    birthDate: "Birth date (optional)",
    add: "Add",
    save: "Save",
    makeAdmin: "Make admin",
    makeAdult: "Make adult",
    remove: "Remove from the house",
    removeConfirm: "Remove",
    leave: "Leave house",
    leaveConfirm: "Leave",
    lastAdmin: "Make another adult admin first.",
    notFound: "Page not found",
  },
};

const INVALID = "קישור ההזמנה הזה כבר לא עובד. בקשו קישור חדש.";

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** Browsers a test opened for itself, closed after it. */
const closeAfterTest: (() => Promise<void>)[] = [];
test.afterEach(async () => {
  for (const close of closeAfterTest.splice(0)) await close();
});

/** A second phone, signed in as `login` on `path`. */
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

const memberList = (page: Page, text: (typeof TEXT)["he"]) =>
  page.getByRole("list", { name: text.members });

// A row by the member's full name: since spec 006 the row shows the first
// name, and the avatar carries the full name (AC-4.1, AC-4.2).
const rowOf = (page: Page, text: (typeof TEXT)["he"], name: string) =>
  memberList(page, text)
    .getByTestId("member-row")
    .filter({ has: page.getByTitle(name, { exact: true }) });

async function setUp(
  testInfo: TestInfo,
  admin: E2eNewcomer,
  adult: E2eNewcomer,
): Promise<{ house: E2eHouse; text: (typeof TEXT)["he"] }> {
  const language = languageOf(testInfo);
  const house = await houseOfTwo(`בית ${testInfo.title.slice(4, 10)}`, admin, adult, language);
  return { house, text: TEXT[language] };
}

test("002 AC-3.1 an admin shares a link from members", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { house, text } = await setUp(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, "/");
  await goTo(page, text.members);
  await page.waitForURL("**/members");

  await expect(page.getByText(text.pendingNone)).toBeVisible();
  await page.getByRole("button", { name: text.createInvite }).click();
  await expect(page.getByTestId("invite-link")).toHaveText(/\/join\/[A-Za-z0-9_-]{43}$/);
  await expect(page.getByRole("button", { name: text.copy })).toBeVisible();
  // The new link is pending, made by the admin.
  await expect(page.getByTestId("pending-invite")).toHaveCount(1);
  await expect(page.getByTestId("pending-invite")).toContainText(text.madeBy(house.adminName));
});

test("002 AC-3.2 pending links can be cancelled", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}, testInfo) => {
  const { text } = await setUp(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, "/members");
  await page.getByRole("button", { name: text.createInvite }).click();
  const link = new URL((await page.getByTestId("invite-link").textContent())!).pathname;
  await expect(page.getByTestId("pending-invite")).toHaveCount(1);

  await page.getByRole("button", { name: text.cancelInvite }).click();
  await expect(page.getByTestId("pending-invite")).toHaveCount(0);
  await expect(page.getByText(text.pendingNone)).toBeVisible();

  // The cancelled link no longer works, for someone without a house.
  const stranger = await createNewcomer(false);
  closeAfterTest.push(() => removeNewcomer(stranger));
  const other = await otherPhone(browser, baseURL, testInfo, stranger, link);
  await expect(other.getByText(INVALID)).toBeVisible();
});

test("002 AC-3.3 adults see members without admin controls", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { house, text } = await setUp(testInfo, newcomer, outsider);
  await signInTo(page, outsider, "/members");

  await expect(rowOf(page, text, house.adminName)).toContainText(text.admin);
  await expect(rowOf(page, text, house.adultName)).toContainText(text.adult);
  await expect(memberList(page, text).getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("link", { name: text.addKid })).toHaveCount(0);
  await expect(page.getByRole("button", { name: text.createInvite })).toHaveCount(0);

  // Admin pages are "not found" for adults.
  for (const path of [`/members/${house.adminId}`, "/members/kids/new"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: text.notFound })).toBeVisible();
  }
});

test("002 AC-3.4 an admin adds and edits a kid", async ({ page, newcomer, outsider }, testInfo) => {
  const { text } = await setUp(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, "/members");

  await page.getByRole("link", { name: text.addKid }).click();
  await page.waitForURL("**/members/kids/new");
  await page.getByLabel(text.kidName, { exact: true }).fill("Noa");
  await page.getByLabel(text.birthDate).fill("2019-04-02");
  await page.getByRole("button", { name: text.add, exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/members");
  await expect(rowOf(page, text, "Noa")).toContainText(text.kid);

  await rowOf(page, text, "Noa").getByRole("link").click();
  await page.waitForURL(/\/members\/[0-9a-f-]{36}$/);
  await expect(page.getByLabel(text.birthDate)).toHaveValue("2019-04-02");
  await page.getByLabel(text.kidName, { exact: true }).fill("Noa B");
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/members");
  await expect(rowOf(page, text, "Noa B")).toContainText(text.kid);
});

test("002 AC-3.5 making an adult admin shows admin controls", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}, testInfo) => {
  const { house, text } = await setUp(testInfo, newcomer, outsider);
  const adultPhone = await otherPhone(browser, baseURL, testInfo, outsider, "/members");
  await expect(adultPhone.getByRole("link", { name: text.addKid })).toHaveCount(0);

  await signInTo(page, newcomer, `/members/${house.adultId}`);
  await page.getByRole("button", { name: text.makeAdmin }).click();
  await expect(page.getByRole("button", { name: text.makeAdult })).toBeVisible();

  // On their next request, without signing out.
  await adultPhone.reload();
  await expect(adultPhone.getByRole("link", { name: text.addKid })).toBeVisible();
  expect(await membershipOf(outsider.userId)).toMatchObject({ role: "admin" });

  await page.getByRole("button", { name: text.makeAdult }).click();
  await expect(page.getByRole("button", { name: text.makeAdmin })).toBeVisible();
  await adultPhone.reload();
  await expect(adultPhone.getByRole("link", { name: text.addKid })).toHaveCount(0);
});

test("002 AC-3.6 the last admin can't step down", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { text } = await setUp(testInfo, newcomer, outsider);
  // The only admin's own row opens their profile: no role control on themselves.
  await signInTo(page, newcomer, "/members");
  await memberList(page, text).getByRole("link").first().click();
  await page.waitForURL("**/profile");

  await page.getByRole("button", { name: text.leave }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: text.leaveConfirm }).click();
  await expect(page.getByRole("alert").filter({ hasText: text.lastAdmin })).toBeVisible();
  expect(await membershipOf(newcomer.userId)).toMatchObject({ role: "admin" });
});

test("002 AC-3.7 a removed member leaves the list", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { house, text } = await setUp(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, "/members");
  await rowOf(page, text, house.adultName).getByRole("link").click();
  await page.waitForURL(`**/members/${house.adultId}`);

  await page.getByRole("button", { name: text.remove }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: text.removeConfirm }).click();
  await page.waitForURL((url) => url.pathname === "/members");
  await expect(rowOf(page, text, house.adultName)).toHaveCount(0);
  await expect(memberList(page, text).getByTestId("member-row")).toHaveCount(1);
  expect(await membershipOf(outsider.userId)).toBeNull();
});

test("002 AC-3.8 a removed member sees create or join", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}, testInfo) => {
  const { house, text } = await setUp(testInfo, newcomer, outsider);
  const adultPhone = await otherPhone(browser, baseURL, testInfo, outsider, "/members");

  await signInTo(page, newcomer, `/members/${house.adultId}`);
  await page.getByRole("button", { name: text.remove }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: text.removeConfirm }).click();
  await page.waitForURL((url) => url.pathname === "/members");

  // Their next request: the create-or-join screen (Hebrew, as before a house).
  await adultPhone.reload();
  await adultPhone.waitForURL("**/no-house");
  await expect(adultPhone.getByRole("link", { name: "יש לי קישור הזמנה" })).toBeVisible();
  await expect(adultPhone.getByText(house.adminName)).toHaveCount(0);
});

test("002 AC-3.9 leaving the house", async ({ page, newcomer, outsider }, testInfo) => {
  const { text } = await setUp(testInfo, newcomer, outsider);
  await signInTo(page, outsider, "/profile");
  await page.getByRole("button", { name: text.leave }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: text.leaveConfirm }).click();
  await page.waitForURL("**/no-house");
  await expect(page.getByRole("link", { name: "יש לי קישור הזמנה" })).toBeVisible();
  expect(await membershipOf(outsider.userId)).toBeNull();
  expect(await membershipOf(newcomer.userId)).toMatchObject({ role: "admin" });
});

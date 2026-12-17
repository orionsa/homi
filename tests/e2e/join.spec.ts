import type { Browser, Page } from "@playwright/test";

import {
  createNewcomer,
  expect,
  membershipOf,
  removeNewcomer,
  test,
  type E2eNewcomer,
} from "./fixtures";
import { signInTo, signInWithForm } from "./helpers";
import { isolate } from "../../src/lib/format.ts";

// Spec 002, T013: joining a house with an invite link (US2). Two browsers:
// the admin makes the link in a browser of their own, and the person who
// opens it uses the project's phone (\`page\`). In Hebrew on both language
// projects, as everyone starts in Hebrew before a house.

const INVALID = "קישור ההזמנה הזה כבר לא עובד. בקשו קישור חדש.";

/**
 * The admin creates a house and makes an invite link, in a browser of their
 * own; returns the link's address (path). The browser closes with the test.
 */
async function houseWithLink(
  browser: Browser,
  baseURL: string | undefined,
  admin: E2eNewcomer,
  name: string,
): Promise<string> {
  const context = await browser.newContext({ baseURL, locale: "he-IL" });
  closeAfterTest.push(() => context.close());
  const page = await context.newPage();
  await createHouseWithLink(page, admin, name);
  const link = page.getByTestId("invite-link");
  return new URL((await link.textContent())!).pathname;
}

/** Browsers and logins a test made for itself, closed or removed after it. */
const closeAfterTest: (() => Promise<void>)[] = [];
test.afterEach(async () => {
  for (const close of closeAfterTest.splice(0)) await close();
});

/** Another login that may create a house, removed after the test. */
async function secondAdmin(): Promise<E2eNewcomer> {
  const admin = await createNewcomer(true);
  closeAfterTest.push(() => removeNewcomer(admin));
  return admin;
}

async function createHouseWithLink(page: Page, admin: E2eNewcomer, name: string): Promise<void> {
  await signInTo(page, admin, "/new-house");
  await page.getByLabel("שם הבית").fill(name);
  await page.getByRole("button", { name: "המשך", exact: true }).click();
  await page.waitForURL("**/setup/you");
  await page.goto("/setup/members");
  await page.getByRole("button", { name: "יצירת קישור הזמנה" }).click();
  await expect(page.getByTestId("invite-link")).toHaveText(/\/join\/[A-Za-z0-9_-]{43}$/);
}

test("002 AC-2.1 a signed-out visitor signs in and returns to the invite", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}) => {
  const invite = await houseWithLink(browser, baseURL, newcomer, "בית ההזמנה");
  await page.goto(invite);
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await signInWithForm(page, outsider.email, outsider.password);
  await page.waitForURL((url) => url.pathname === invite);
  await expect(page.getByRole("heading", { name: "בית ההזמנה" })).toBeVisible();
});

test("002 AC-2.2 the invite shows only house name, emoji and inviter", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}) => {
  const invite = await houseWithLink(browser, baseURL, newcomer, "בית התצוגה");
  await signInTo(page, outsider, invite);

  const main = page.getByRole("main");
  await expect(main.getByRole("heading")).toHaveText(["בית התצוגה"]);
  await expect(main.getByText("🏠")).toBeVisible();
  // The admin is named from their sign-in account: test logins use the start of the email.
  const adminName = newcomer.email.split("@")[0]!.slice(0, 40);
  await expect(main.getByText(`הזמנה מאת ${isolate(adminName)}`, { exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: "הצטרפות" })).toBeVisible();
  // Nothing else about the house: no members, photos or other links.
  await expect(main.getByRole("link")).toHaveText(["לא עכשיו"]);
  await expect(main.locator("img")).toHaveCount(0);
});

test("002 AC-2.3 joining lands in the house as adult", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}) => {
  const invite = await houseWithLink(browser, baseURL, newcomer, "בית ההצטרפות");
  await signInTo(page, outsider, invite);
  await page.getByRole("button", { name: "הצטרפות" }).click();

  // The short "you" step, prefilled, with a colour no one in the house uses (the admin has 1).
  await page.waitForURL("**/setup/you");
  await expect(page.getByLabel("השם שלך")).toHaveValue(outsider.email.split("@")[0]!.slice(0, 40));
  await expect(page.getByRole("radio", { name: "צבע 2", exact: true })).toBeChecked();
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  // Spec 008: then "Install and notifications", skipped here.
  await page.waitForURL("**/setup/notifications");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.getByTestId("page-body").getByText("בית ההצטרפות")).toBeVisible();
  expect(await membershipOf(outsider.userId)).toEqual({ houseName: "בית ההצטרפות", role: "adult" });
});

test("002 AC-2.4 an invalid link shows one message", async ({ page, outsider }) => {
  await signInTo(page, outsider, "/", "/no-house");
  for (const path of [`/join/${"A".repeat(43)}`, "/join/not-a-token"]) {
    await page.goto(path);
    const main = page.getByRole("main");
    await expect(main.getByText(INVALID, { exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: "הצטרפות" })).toHaveCount(0);
  }
});

test("002 AC-2.5 a member opening a link is told one house only", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}) => {
  // The outsider joins first, then opens another house's link.
  const first = await houseWithLink(browser, baseURL, newcomer, "הבית הראשון");
  await signInTo(page, outsider, first);
  await page.getByRole("button", { name: "הצטרפות" }).click();
  await page.waitForURL("**/setup/you");
  const other = await houseWithLink(browser, baseURL, await secondAdmin(), "בית אחר");

  await page.goto(other);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "בית אחד בכל פעם" })).toBeVisible();
  await expect(
    main.getByText("כבר יש לך בית. בהומי כל אחד שייך לבית אחד בכל פעם.", { exact: true }),
  ).toBeVisible();
  await expect(main.getByRole("button", { name: "הצטרפות" })).toHaveCount(0);
  await expect(main.getByText("בית אחר")).toHaveCount(0);
  await main.getByRole("link", { name: "לבית שלך" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  expect(await membershipOf(outsider.userId)).toEqual({ houseName: "הבית הראשון", role: "adult" });
});

test("002 AC-2.7 pasting a link opens the invite", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}) => {
  const invite = await houseWithLink(browser, baseURL, newcomer, "בית ההדבקה");
  await signInTo(page, outsider, "/", "/no-house");
  await page.getByRole("link", { name: "יש לי קישור הזמנה" }).click();
  await page.waitForURL("**/join");

  // Something that isn't a link is refused, with a message.
  await page.getByLabel("קישור הזמנה").fill("שלום");
  await page.getByRole("button", { name: "פתיחת ההזמנה" }).click();
  await expect(page.getByText("זה לא קישור הזמנה. העתיקו את הקישור כולו ונסו שוב.")).toBeVisible();

  // The whole shared message works, as it arrives in WhatsApp.
  await page.getByLabel("קישור הזמנה").fill(`הצטרפו לבית שלנו בהומי: ${baseURL}${invite}`);
  await page.getByRole("button", { name: "פתיחת ההזמנה" }).click();
  await page.waitForURL((url) => url.pathname === invite);
  await expect(page.getByRole("heading", { name: "בית ההדבקה" })).toBeVisible();
});

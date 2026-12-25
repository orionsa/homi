import type { Page, TestInfo } from "@playwright/test";

import { expect, test, type E2eNewcomer } from "./fixtures";
import { designOf, signInTo, watchCspViolations } from "./helpers";

// Spec 002, T010: the create-or-join screen, the house step and the "you"
// step (US1). Each test signs in a throwaway login without a house; the house
// it creates is removed afterwards (tests/e2e/fixtures.ts). Everything before
// and just after creating a house is in Hebrew (a new member starts in
// Hebrew), so the texts here are Hebrew on both language projects.

/** Signs the newcomer in and fills the house step with just a name. */
async function createHouse(page: Page, newcomer: E2eNewcomer, name: string) {
  await signInTo(page, newcomer, "/new-house");
  await page.getByLabel("שם הבית").fill(name);
  await page.getByRole("button", { name: "המשך", exact: true }).click();
  await page.waitForURL("**/setup/you");
}

/** The colours the house step offers first, and another choice: looks, or accent colours in today's design (spec 012). */
const coloursOf = (testInfo: TestInfo) =>
  designOf(testInfo) === "look"
    ? { attribute: "data-look", first: "ocean", other: { name: "כחול לילה", value: "night" } }
    : { attribute: "data-palette", first: "teal", other: { name: "ורד", value: "rose" } };

test("002 AC-1.1 a newcomer sees create or join and nothing else", async ({ page, newcomer }) => {
  const violations = watchCspViolations(page);
  await signInTo(page, newcomer, "/", "/no-house");
  await expect(page.getByRole("heading", { name: "ברוכים הבאים להומי" })).toBeVisible();
  await expect(page.getByRole("link", { name: "יצירת בית" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "הצטרפות לבית" })).toBeVisible();
  await expect(page.getByText("קישור ההזמנה")).toBeVisible();
  await expect(page.getByRole("button", { name: "יציאה" })).toBeVisible();
  // No other screen: members-only pages send them back here.
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/no-house$/);
  expect(violations).toEqual([]);
});

test("002 AC-1.10 someone not on the allowlist sees only join", async ({ page, outsider }) => {
  await signInTo(page, outsider, "/", "/no-house");
  await expect(page.getByRole("heading", { name: "הצטרפות לבית" })).toBeVisible();
  await expect(page.getByRole("link", { name: "יצירת בית" })).toHaveCount(0);
  const response = await page.goto("/new-house");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "הדף לא נמצא" })).toBeVisible();
});

test("002 AC-1.3 the house step previews the colours", async ({ page, newcomer }, testInfo) => {
  const { attribute, first, other } = coloursOf(testInfo);
  await signInTo(page, newcomer, "/new-house");
  await expect(page.getByText("שלב 1 מתוך 6")).toBeVisible();
  await expect(page.getByLabel("שם הבית")).toBeVisible();
  // The suggested emoji is chosen; the colours start as the first ones.
  await expect(page.getByRole("radio", { name: "🏠" })).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute(attribute, first);
  await page.locator("label", { has: page.getByRole("radio", { name: other.name }) }).click();
  await expect(page.locator("html")).toHaveAttribute(attribute, other.value);
  // The name is required.
  await page.getByRole("button", { name: "המשך", exact: true }).click();
  await expect(page).toHaveURL(/\/new-house$/);
});

test("002 AC-1.3 the chosen colour stays on after creating the house, without a reload", async ({
  page,
  newcomer,
}, testInfo) => {
  const { attribute, other } = coloursOf(testInfo);
  await signInTo(page, newcomer, "/new-house");
  await page.getByLabel("שם הבית").fill("בית הצבע");
  await page.locator("label", { has: page.getByRole("radio", { name: other.name }) }).click();
  // A marker on the window: gone if the page were reloaded.
  await page.evaluate(() => Object.assign(window, { stayedOnPage: true }));
  await page.getByRole("button", { name: "המשך", exact: true }).click();
  await page.waitForURL("**/setup/you");
  await expect(page.getByText("שלב 2 מתוך 6")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute(attribute, other.value);
  expect(await page.evaluate(() => "stayedOnPage" in window)).toBe(true);
});

test("002 AC-1.4 the you step is prefilled", async ({ page, newcomer }) => {
  await createHouse(page, newcomer, "בית הבדיקה");
  await expect(page.getByText("שלב 2 מתוך 6")).toBeVisible();
  // Test logins have no Google name or picture: the start of the email, and initials.
  const expected = newcomer.email.split("@")[0]!.slice(0, 40);
  await expect(page.getByLabel("השם שלך")).toHaveValue(expected);
  await expect(page.getByRole("group", { name: "התמונה שלך" }).locator("img")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "צבע 1", exact: true })).toBeChecked();
});

test("002 AC-1.6 skipping a step saves nothing", async ({ page, newcomer }) => {
  await createHouse(page, newcomer, "בית הדילוג");
  await page.getByLabel("השם שלך").fill("שם שלא יישמר");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL("**/setup/members");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  // Spec 003: then "Money basics" (while money is released), skipped too.
  await page.waitForURL("**/setup/money");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  // Spec 005: then "Shopping" (while shopping is released), skipped too.
  await page.waitForURL("**/setup/shopping");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  // Spec 008: then "Install and notifications", skipped here.
  await page.waitForURL("**/setup/notifications");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  // The name wasn't saved, and every skipped step waits on the checklist.
  await expect(page.getByText("שם שלא יישמר")).toHaveCount(0);
  const checklist = page.getByRole("region", { name: "להשלים את ההגדרה" });
  await expect(checklist.getByRole("link")).toHaveText([
    "להוסיף את השם, התמונה והצבע שלך",
    "להזמין את שאר בני הבית",
    "להגדיר את בסיס הכסף",
    "לבחור את מוצרי הקנייה הקבועים",
    "להתקין ולהפעיל התראות",
  ]);
});

test("002 AC-1.9 a member opening /new-house goes home", async ({ page, newcomer }) => {
  await createHouse(page, newcomer, "בית אחד בלבד");
  await page.goto("/new-house");
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.getByTestId("page-body").getByText("בית אחד בלבד")).toBeVisible();
});

test("002 AC-4.4 saving the you step stores the name, colour and a shrunk photo", async ({
  page,
  newcomer,
}) => {
  const violations = watchCspViolations(page);
  await createHouse(page, newcomer, "בית התמונה");
  await page.getByLabel("השם שלך").fill("דנה");
  await page
    .locator("label", { has: page.getByRole("radio", { name: "צבע 5", exact: true }) })
    .click();
  // A small photo-like picture, made in the browser.
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 700;
    const context = canvas.getContext("2d")!;
    const gradient = context.createLinearGradient(0, 0, 900, 700);
    gradient.addColorStop(0, "#0f766e");
    gradient.addColorStop(1, "#fbbf24");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 900, 700);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  await page
    .getByRole("group", { name: "התמונה שלך" })
    .locator('input[type="file"][accept="image/*"]')
    .setInputFiles({ name: "me.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.getByRole("group", { name: "התמונה שלך" }).locator("img")).toHaveAttribute(
    "src",
    /^blob:/,
  );
  await page.getByRole("button", { name: "שמירה והמשך" }).click();
  await page.waitForURL("**/setup/members");
  await page.goto("/");
  await expect(page.getByText("דנה", { exact: true })).toBeVisible();
  // The avatar shows the stored photo, from Homi's own address.
  await expect(page.locator('main img[src^="/photos/"]')).toHaveCount(1);
  // "you" is off the checklist; "members" (and specs 003's and 005's steps) stay.
  const checklist = page.getByRole("region", { name: "להשלים את ההגדרה" });
  await expect(checklist.getByRole("link")).toHaveText([
    "להזמין את שאר בני הבית",
    "להגדיר את בסיס הכסף",
    "לבחור את מוצרי הקנייה הקבועים",
    "להתקין ולהפעיל התראות",
  ]);
  expect(violations).toEqual([]);
});

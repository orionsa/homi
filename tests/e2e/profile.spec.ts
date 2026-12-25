import type { Browser, Page, TestInfo } from "@playwright/test";

import { createMember, expect, removeMember, test } from "./fixtures";
import {
  isHebrew,
  openNavigation,
  pageBackgrounds,
  rgb,
  signInWithForm,
  signOutFromNavigation,
} from "./helpers";

// Spec 001, T022: the member's language and theme (AC-1.3, AC-1.4, AC-1.9).
// Each test has its own throwaway member, so changing settings here never
// affects another test.

/** The page background the browser reports, in the project's design (spec 012). */
const backgrounds = (testInfo: TestInfo) => {
  const { light, dark } = pageBackgrounds(testInfo);
  return { LIGHT: rgb(light), DARK: rgb(dark) };
};
const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** Signs in from a fresh browser: another device, as far as the app knows. */
async function onAnotherDevice(
  browser: Browser,
  locale: string,
  colorScheme: "light" | "dark",
  email: string,
  password: string,
) {
  const context = await browser.newContext({
    locale,
    colorScheme,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto("/sign-in");
  await signInWithForm(page, email, password);
  await expect(page).toHaveURL(/\/$/);
  return { page, close: () => context.close() };
}

test("AC-1.3 Hebrew is right-to-left by default", async ({ page }) => {
  // A new member, language not set: the database default applies.
  const member = await createMember();
  try {
    await page.goto("/sign-in");
    await signInWithForm(page, member.email, member.password);
    await expect(page).toHaveURL(/\/$/);
    // Even in an English browser, a new member sees Hebrew, right-to-left.
    await expect(page.locator("html")).toHaveAttribute("lang", "he");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const navigation = await openNavigation(page);
    await expect(navigation.getByRole("link", { name: "פרופיל" })).toBeVisible();
  } finally {
    await removeMember(member);
  }
});

test("AC-1.4 language persists across sessions", async ({ page, member, browser }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/sign-in");
  await signInWithForm(page, member.email, member.password);
  await page.goto("/profile");

  // Switch to the other language: the whole page changes at once.
  const other = hebrew
    ? { name: "English", lang: "en", dir: "ltr", title: "Profile", signOut: "Sign out" }
    : { name: "עברית", lang: "he", dir: "rtl", title: "פרופיל", signOut: "יציאה" };
  await page.getByRole("button", { name: other.name }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", other.lang);
  await expect(page.locator("html")).toHaveAttribute("dir", other.dir);
  await expect(page.getByRole("heading", { name: other.title })).toBeVisible();
  await expect(page.getByRole("button", { name: other.name })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Sign out and back in on another device, whose browser prefers the first language:
  // the member's language still wins.
  await page.goto("/");
  await signOutFromNavigation(page);
  await expect(page).toHaveURL(/\/sign-in$/);
  const device = await onAnotherDevice(
    browser,
    testInfo.project.use.locale ?? "he-IL",
    "light",
    member.email,
    member.password,
  );
  await expect(device.page.locator("html")).toHaveAttribute("lang", other.lang);
  await expect(device.page.locator("html")).toHaveAttribute("dir", other.dir);
  await device.close();
});

test("AC-1.9 theme persists and follows device", async ({ page, member, browser }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  const { LIGHT, DARK } = backgrounds(testInfo);
  const names = hebrew
    ? { light: "בהיר", system: "לפי המכשיר" }
    : { light: "Light", system: "Follow device" };

  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/sign-in");
  await signInWithForm(page, member.email, member.password);
  await page.goto("/profile");
  // New members follow the device: dark here.
  await expect(page.getByRole("button", { name: names.system })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect.poll(() => background(page)).toBe(DARK);

  // Light, although the device is dark: at once, and still after a reload.
  await page.getByRole("button", { name: names.light }).click();
  await expect.poll(() => background(page)).toBe(LIGHT);
  await page.reload();
  await expect.poll(() => background(page)).toBe(LIGHT);

  // Remembered on another device that's in dark mode.
  const device = await onAnotherDevice(
    browser,
    testInfo.project.use.locale ?? "he-IL",
    "dark",
    member.email,
    member.password,
  );
  await expect.poll(() => background(device.page)).toBe(LIGHT);
  await device.close();

  // Back to following the device, which then switches to light without a reload.
  await page.getByRole("button", { name: names.system }).click();
  await expect.poll(() => background(page)).toBe(DARK);
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => background(page)).toBe(LIGHT);
});

// Spec 002, T016: the full profile (name, photo, colour) next to language and look.

test("002 AC-4.2 my name, photo and colour show in members", async ({ page, member }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  const text = hebrew
    ? { name: "השם שלך", colour: "צבע 11", save: "שמירה", saved: "נשמר", members: "בני הבית" }
    : { name: "Your name", colour: "Colour 11", save: "Save", saved: "Saved", members: "Members" };
  const newName = `${member.displayName} ${member.memberId.slice(0, 6)}`;
  await page.goto("/sign-in");
  await signInWithForm(page, member.email, member.password);
  await page.goto("/profile");
  await page.waitForLoadState("networkidle");

  await page.getByLabel(text.name).fill(newName);
  await page
    .locator("label", { has: page.getByRole("radio", { name: text.colour, exact: true }) })
    .click();
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(page.getByText(text.saved, { exact: true })).toBeVisible();

  // Kept after a reload, and shown on home and in Members.
  await page.reload();
  await expect(page.getByLabel(text.name)).toHaveValue(newName);
  await expect(page.getByRole("radio", { name: text.colour, exact: true })).toBeChecked();
  await page.goto("/");
  await expect(page.getByText(newName, { exact: true })).toBeVisible();
  await page.goto("/members");
  const row = page
    .getByRole("list", { name: text.members })
    .getByTestId("member-row")
    .filter({ has: page.getByTitle(newName, { exact: true }) });
  await expect(row).toHaveCount(1);
  await expect(row.locator('[class*="bg-member-11"]')).toHaveCount(1);
});

test("002 AC-4.3 language and look still work", async ({ page, member }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/sign-in");
  await signInWithForm(page, member.email, member.password);
  await page.goto("/profile");
  // The new profile fields are there, in the member's language…
  await expect(page.getByLabel(hebrew ? "השם שלך" : "Your name")).toHaveValue(member.displayName);
  // …and the language and look choices still save at once (spec 001, AC-1.4, AC-1.9).
  await page.getByRole("button", { name: hebrew ? "English" : "עברית" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", hebrew ? "en" : "he");
  await expect(page.getByLabel(hebrew ? "Your name" : "השם שלך")).toHaveValue(member.displayName);
  await page.getByRole("button", { name: hebrew ? "Dark" : "כהה" }).click();
  await expect.poll(() => background(page)).toBe(backgrounds(testInfo).DARK);
});

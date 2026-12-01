import type { Browser, Page } from "@playwright/test";

import { createMember, expect, removeMember, test } from "./fixtures";
import { isHebrew, signInWithForm } from "./helpers";

// Spec 001, T022: the member's language and theme (AC-1.3, AC-1.4, AC-1.9).
// Each test has its own throwaway member, so changing settings here never
// affects another test.

const DARK = "rgb(15, 17, 21)";
const LIGHT = "rgb(255, 255, 255)";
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
  await page.goto("/");
  await signInWithForm(page, email, locale === "he-IL", password);
  await expect(page).toHaveURL(/\/$/);
  return { page, close: () => context.close() };
}

test("AC-1.3 Hebrew is right-to-left by default", async ({ page }, testInfo) => {
  // A new member, language not set: the database default applies.
  const member = await createMember();
  try {
    await page.goto("/");
    await signInWithForm(
      page,
      member.email,
      isHebrew(testInfo.project.use.locale),
      member.password,
    );
    await expect(page).toHaveURL(/\/$/);
    // Even in an English browser, a new member sees Hebrew, right-to-left.
    await expect(page.locator("html")).toHaveAttribute("lang", "he");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("link", { name: "פרופיל" })).toBeVisible();
  } finally {
    await removeMember(member);
  }
});

test("AC-1.4 language persists across sessions", async ({ page, member, browser }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/");
  await signInWithForm(page, member.email, hebrew, member.password);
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

  // Sign out and back in on another device, whose browser prefers the first language.
  await page.goto("/");
  await page.getByRole("button", { name: other.signOut }).click();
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
  const names = hebrew
    ? { light: "בהיר", system: "לפי המכשיר" }
    : { light: "Light", system: "Follow device" };

  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await signInWithForm(page, member.email, hebrew, member.password);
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

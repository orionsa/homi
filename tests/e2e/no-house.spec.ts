import { expect, test } from "@playwright/test";

import { signInWithForm } from "./helpers";

// Spec 001, T020 (AC-1.8): a login that isn't in any house sees only the
// screen for people without a house, with a way to sign out. Without a
// member's language, it's in Hebrew whatever the browser's language.
// Since spec 002 (T010) that screen offers creating or joining a house
// wherever the `houses` switch is on, as it always is here; production with
// the switch off keeps spec 001's "not part of a house yet" text.

test("AC-1.8 user without a house sees only the no-house screen", async ({ page }) => {
  await page.goto("/sign-in");
  await signInWithForm(page, "nohouse@example.com");
  await expect(page).toHaveURL(/\/no-house$/);
  await expect(page.getByRole("heading", { name: "ברוכים הבאים להומי" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByText("nohouse@example.com")).toBeVisible();
  await expect(page.getByRole("button", { name: "יציאה" })).toBeVisible();

  // Members-only pages send them back here.
  await page.goto("/");
  await expect(page).toHaveURL(/\/no-house$/);
});

test("AC-1.8 a member with a house never sees the no-house screen", async ({ page }) => {
  await page.goto("/sign-in?next=%2Fno-house");
  await signInWithForm(page, "adult.a@example.com");
  await expect(page).toHaveURL(/\/$/);
});

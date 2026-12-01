import { expect, test } from "@playwright/test";

import { isHebrew, signInWithForm } from "./helpers";

// Spec 001, T020 (AC-1.8): a login that isn't in any house sees only the
// "not part of a house yet" screen, with a way to sign out.

test("AC-1.8 user without a house sees only the no-house screen", async ({ page }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/");
  await signInWithForm(page, "nohouse@example.com", hebrew);
  await expect(page).toHaveURL(/\/no-house$/);
  await expect(
    page.getByRole("heading", {
      name: hebrew ? "עדיין לא הצטרפת לבית" : "You're not part of a house yet",
    }),
  ).toBeVisible();
  await expect(page.getByText("nohouse@example.com")).toBeVisible();
  await expect(page.getByRole("button", { name: hebrew ? "יציאה" : "Sign out" })).toBeVisible();

  // Members-only pages send them back here.
  await page.goto("/");
  await expect(page).toHaveURL(/\/no-house$/);
});

test("AC-1.8 a member with a house never sees the no-house screen", async ({ page }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/sign-in?next=%2Fno-house");
  await signInWithForm(page, "adult.a@example.com", hebrew);
  await expect(page).toHaveURL(/\/$/);
});

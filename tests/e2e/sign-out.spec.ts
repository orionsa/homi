import { expect, test } from "@playwright/test";

import { isHebrew, signInWithForm } from "./helpers";

// Spec 001, T020 (AC-1.5, FR-004): signing out ends the session, and Back
// doesn't show a signed-in page.

test("AC-1.5 sign out and Back", async ({ page }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/sign-in?next=%2Fno-house");
  await signInWithForm(page, "nohouse@example.com", hebrew);
  await expect(page).toHaveURL(/\/no-house$/);

  await page.getByRole("button", { name: hebrew ? "יציאה" : "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(
    page.getByText(hebrew ? "עדיין לא הצטרפת לבית" : "You're not part of a house yet"),
  ).toHaveCount(0);

  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("FR-004 another site can't sign you out", async ({ page }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/sign-in?next=%2Fno-house");
  await signInWithForm(page, "nohouse@example.com", hebrew);
  await expect(page).toHaveURL(/\/no-house$/);

  // A form on another site posting to /sign-out, with this browser's cookies.
  const response = await page.request.post("/sign-out", {
    headers: { Origin: "https://elsewhere.example" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(403);
  await page.goto("/no-house");
  await expect(page).toHaveURL(/\/no-house$/);
});

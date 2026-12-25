import { randomUUID } from "node:crypto";

import { expect, test } from "./fixtures";
import { clearCookiesKeepingDesign, isHebrew, signInWithForm, testPassword } from "./helpers";

// The sign-in screen is always in Hebrew (docs/product/ui-ux.md); signed in,
// pages use the member's language.

// Spec 001, T019: the sign-in screen outside production, with the seeded test
// logins (npm run seed). Production is checked in production/sign-in.spec.ts.

test("AC-1.7 test sign-in works outside production", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByLabel("אימייל")).toBeVisible();
  await signInWithForm(page, "adult.a@example.com");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: /^(היום|Today)$/ })).toBeVisible();
});

test("AC-1.1 protected page redirects to sign-in and back", async ({ page }) => {
  await page.goto("/dev/session-expiry?draft=1");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fdev%2Fsession-expiry%3Fdraft%3D1$/);
  await signInWithForm(page, "adult.a@example.com");
  await expect(page).toHaveURL(/\/dev\/session-expiry\?draft=1$/);

  // Signed in: the sign-in page sends you on, and pages aren't kept for Back.
  await page.goto("/sign-in");
  await expect(page).toHaveURL(/\/$/);
  const response = await page.goto("/");
  expect(response?.headers()["cache-control"]).toContain("no-store");
});

/** Submits the sign-in form and returns the error it shows. */
async function failedAttempt(
  page: import("@playwright/test").Page,
  email: string,
  password: string,
): Promise<string> {
  await page.goto("/sign-in");
  await page.getByLabel("אימייל").fill(email);
  await page.getByLabel("סיסמה").fill(password);
  await page.getByRole("button", { name: "כניסה", exact: true }).click();
  // Not Next.js's own (empty) route announcer, which is also an alert.
  const alert = page.getByRole("alert").filter({ hasText: /\S/ });
  await expect(alert).toBeVisible();
  return alert.innerText();
}

// Wrong passwords count towards the sign-in limit (AC-7.8), so these tests
// use a throwaway member or a random unknown email, never a seeded login.

test("FR-006 error doesn't reveal account existence", async ({ page, member }) => {
  const message = "האימייל או הסיסמה שגויים.";
  const attempt = (email: string) => failedAttempt(page, email, `${testPassword()}-wrong`);
  const wrongPassword = await attempt(member.email);
  const unknownEmail = await attempt(`nobody-${randomUUID()}@example.com`);
  expect(wrongPassword).toBe(message);
  expect(unknownEmail).toBe(wrongPassword);
  await expect(page).toHaveURL(/\/sign-in/);
});

test("AC-7.8 repeated failed sign-ins are rate limited", async ({ page, member }) => {
  const wrong = "האימייל או הסיסמה שגויים.";
  const tooMany = "יותר מדי ניסיונות. כדאי לחכות כמה דקות ולנסות שוב.";
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    expect(await failedAttempt(page, member.email, `${member.password}-wrong`)).toBe(wrong);
  }
  // Now refused, even with the right password, and still on the sign-in page.
  expect(await failedAttempt(page, member.email, member.password)).toBe(tooMany);
  await expect(page).toHaveURL(/\/sign-in/);
  // Other people can still sign in.
  expect(await failedAttempt(page, `nobody-${randomUUID()}@example.com`, "x")).toBe(wrong);
});

test("expired session returns to the same page after sign-in and warns about unsaved input", async ({
  page,
  context,
  member,
}, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/sign-in?next=%2Fdev%2Fsession-expiry");
  await signInWithForm(page, member.email, member.password);
  await expect(page).toHaveURL(/\/dev\/session-expiry$/);

  // The session ends (as if it expired), with text typed but not saved.
  await clearCookiesKeepingDesign(context);
  await page.getByLabel(hebrew ? "טקסט לשמירה" : "Text to save").fill("half-written note");

  const dialog = page.waitForEvent("dialog");
  await page.getByRole("button", { name: hebrew ? "שמירה" : "Save" }).click();
  const warning = await dialog;
  expect(warning.message()).toContain(hebrew ? "החיבור הסתיים" : "Your session has ended");
  await warning.accept();

  await expect(page).toHaveURL(/\/sign-in\?next=%2Fdev%2Fsession-expiry$/);
  await signInWithForm(page, member.email, member.password);
  await expect(page).toHaveURL(/\/dev\/session-expiry$/);
});

test("staying on the page keeps the typed input when the warning is refused", async ({
  page,
  context,
  member,
}, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/sign-in?next=%2Fdev%2Fsession-expiry");
  await signInWithForm(page, member.email, member.password);
  await clearCookiesKeepingDesign(context);
  const field = page.getByLabel(hebrew ? "טקסט לשמירה" : "Text to save");
  await field.fill("keep me");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: hebrew ? "שמירה" : "Save" }).click();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/dev\/session-expiry$/);
  await expect(field).toHaveValue("keep me");
});

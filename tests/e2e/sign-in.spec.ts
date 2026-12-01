import { expect, test } from "./fixtures";
import { isHebrew, signInWithForm, testPassword } from "./helpers";

// Spec 001, T019: the sign-in screen outside production, with the seeded test
// logins (npm run seed). Production is checked in production/sign-in.spec.ts.

test("AC-1.7 test sign-in works outside production", async ({ page }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/sign-in");
  await expect(page.getByLabel(hebrew ? "אימייל" : "Email")).toBeVisible();
  await signInWithForm(page, "adult.a@example.com", hebrew);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Homi" })).toBeVisible();
});

test("AC-1.1 protected page redirects to sign-in and back", async ({ page }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/dev/session-expiry?draft=1");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fdev%2Fsession-expiry%3Fdraft%3D1$/);
  await signInWithForm(page, "adult.a@example.com", hebrew);
  await expect(page).toHaveURL(/\/dev\/session-expiry\?draft=1$/);

  // Signed in: the sign-in page sends you on, and pages aren't kept for Back.
  await page.goto("/sign-in");
  await expect(page).toHaveURL(/\/$/);
  const response = await page.goto("/");
  expect(response?.headers()["cache-control"]).toContain("no-store");
});

test("FR-006 error doesn't reveal account existence", async ({ page }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  const message = hebrew ? "האימייל או הסיסמה שגויים." : "The email or password is incorrect.";
  const attempt = async (email: string) => {
    await page.goto("/sign-in");
    await page.getByLabel(hebrew ? "אימייל" : "Email").fill(email);
    await page.getByLabel(hebrew ? "סיסמה" : "Password").fill(`${testPassword()}-wrong`);
    await page.getByRole("button", { name: hebrew ? "כניסה" : "Sign in", exact: true }).click();
    // Not Next.js's own (empty) route announcer, which is also an alert.
    const alert = page.getByRole("alert").filter({ hasText: /\S/ });
    await expect(alert).toBeVisible();
    return alert.innerText();
  };
  const wrongPassword = await attempt("adult.a@example.com");
  const unknownEmail = await attempt("nobody-here@example.com");
  expect(wrongPassword).toBe(message);
  expect(unknownEmail).toBe(wrongPassword);
  await expect(page).toHaveURL(/\/sign-in/);
});

test("expired session returns to the same page after sign-in and warns about unsaved input", async ({
  page,
  context,
  member,
}, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/sign-in?next=%2Fdev%2Fsession-expiry");
  await signInWithForm(page, member.email, hebrew, member.password);
  await expect(page).toHaveURL(/\/dev\/session-expiry$/);

  // The session ends (as if it expired), with text typed but not saved.
  await context.clearCookies();
  await page.getByLabel(hebrew ? "טקסט לשמירה" : "Text to save").fill("half-written note");

  const dialog = page.waitForEvent("dialog");
  await page.getByRole("button", { name: hebrew ? "שמירה" : "Save" }).click();
  const warning = await dialog;
  expect(warning.message()).toContain(hebrew ? "החיבור הסתיים" : "Your session has ended");
  await warning.accept();

  await expect(page).toHaveURL(/\/sign-in\?next=%2Fdev%2Fsession-expiry$/);
  await signInWithForm(page, member.email, hebrew, member.password);
  await expect(page).toHaveURL(/\/dev\/session-expiry$/);
});

test("staying on the page keeps the typed input when the warning is refused", async ({
  page,
  context,
  member,
}, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/sign-in?next=%2Fdev%2Fsession-expiry");
  await signInWithForm(page, member.email, hebrew, member.password);
  await context.clearCookies();
  const field = page.getByLabel(hebrew ? "טקסט לשמירה" : "Text to save");
  await field.fill("keep me");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: hebrew ? "שמירה" : "Save" }).click();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/dev\/session-expiry$/);
  await expect(field).toHaveValue("keep me");
});

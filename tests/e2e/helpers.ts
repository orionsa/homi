import { expect, type Page } from "@playwright/test";

/** The seeded test logins' password (npm run setup:local; CI generates one). */
export function testPassword(): string {
  const password = process.env.TEST_USER_PASSWORD;
  if (!password) throw new Error("TEST_USER_PASSWORD isn't set: run npm run setup:local first.");
  return password;
}

export function isHebrew(locale: string | undefined): boolean {
  return locale !== "en-US";
}

/** Signs in through the sign-in screen's test form, from wherever the page is. */
export async function signInWithForm(
  page: Page,
  email: string,
  hebrew: boolean,
  password: string = testPassword(),
): Promise<void> {
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByLabel(hebrew ? "אימייל" : "Email").fill(email);
  await page.getByLabel(hebrew ? "סיסמה" : "Password").fill(password);
  await page.getByRole("button", { name: hebrew ? "כניסה" : "Sign in", exact: true }).click();
  // Signed in once the browser has moved on from the sign-in page.
  await page.waitForURL((url) => url.pathname !== "/sign-in");
}

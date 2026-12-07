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

/**
 * Signs in through the sign-in screen's test form, from wherever the page is.
 * The sign-in screen is always in Hebrew, whatever the browser's language.
 */
export async function signInWithForm(
  page: Page,
  email: string,
  password: string = testPassword(),
): Promise<void> {
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByLabel("אימייל").fill(email);
  await page.getByLabel("סיסמה").fill(password);
  await page.getByRole("button", { name: "כניסה", exact: true }).click();
  // Signed in once the browser has moved on from the sign-in page.
  await page.waitForURL((url) => url.pathname !== "/sign-in");
}

/**
 * Signs a throwaway member in (tests/e2e/fixtures.ts), then opens `path`.
 * Pages then show the member's language, which the fixture sets from the
 * project (he-IL or en-US): the way to see English, since signed-out pages
 * are always Hebrew.
 */
export async function openAsMember(
  page: Page,
  member: { email: string; password: string },
  path: string,
) {
  await page.goto("/sign-in");
  await signInWithForm(page, member.email, member.password);
  return page.goto(path);
}

/**
 * Signs a login in through the sign-in screen, going straight on to `path`
 * (the sign-in screen's `next`), and waits until the page it lands on is
 * `landsOn` (by default `path`). Unlike openAsMember, it never starts a page
 * load while a redirect is still under way: someone without a house is sent
 * on from "/" to /no-house, and Safari lets that second hop cancel a page load
 * started too early (spec 002, T010).
 */
export async function signInTo(
  page: Page,
  login: { email: string; password: string },
  path: string,
  landsOn: string = path,
): Promise<void> {
  await page.goto(`/sign-in?next=${encodeURIComponent(path)}`);
  await signInWithForm(page, login.email, login.password);
  await page.waitForURL((url) => url.pathname === landsOn);
}

/**
 * Collects every Content Security Policy violation on the page: the browser's
 * own report event and its console message ("Refused to …"), so a blocked
 * script or style can't slip by unnoticed.
 */
export function watchCspViolations(page: Page): string[] {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy|Refused to/i.test(message.text())) violations.push(message.text());
  });
  void page.exposeFunction("__reportCspViolation", (text: string) => violations.push(text));
  void page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const report = (window as unknown as { __reportCspViolation: (text: string) => void })
        .__reportCspViolation;
      void report(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });
  return violations;
}

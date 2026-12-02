import { expect, test, type Page } from "@playwright/test";

import { isHebrew, signInWithForm } from "./helpers";

// Spec 001, T027: security headers and the Content Security Policy (AC-7.4),
// on the production build these tests run against (playwright.config.ts).

/**
 * Collects every Content Security Policy violation on the page: the browser's
 * own report event and its console message ("Refused to …"), so a blocked
 * script or style can't slip by unnoticed.
 */
function watchCspViolations(page: Page): string[] {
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

test("AC-7.4 security headers present", async ({ page }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  const pages: string[] = [];

  const signInPage = await page.goto("/sign-in");
  pages.push("/sign-in");
  await signInWithForm(page, "adult.a@example.com", hebrew);
  const responses = [signInPage];
  for (const path of ["/", "/profile"]) {
    responses.push(await page.goto(path));
    pages.push(path);
  }

  for (const [index, response] of responses.entries()) {
    const path = pages[index];
    const headers = response!.headers();
    const csp = headers["content-security-policy"] ?? "";
    expect(csp, path).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp, path).toContain("frame-ancestors 'none'");
    expect(csp, path).toMatch(/connect-src 'self' https?:\/\/\S+ wss?:\/\/\S+(;|$)/);
    expect(headers["strict-transport-security"], path).toMatch(/^max-age=\d+/);
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"], path).toContain("camera=()");
  }

  // A fresh nonce on every request.
  const again = await page.goto("/");
  const nonceOf = (csp: string | undefined) => csp?.match(/'nonce-([^']+)'/)?.[1];
  expect(nonceOf(again?.headers()["content-security-policy"])).not.toBe(
    nonceOf(responses[1]!.headers()["content-security-policy"]),
  );
});

test("AC-7.4 no CSP violations during sign-in", async ({ page }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  const violations = watchCspViolations(page);

  await page.goto("/profile");
  await signInWithForm(page, "adult.a@example.com", hebrew);
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Moving between screens in the app loads more scripts under the same policy.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Homi" })).toBeVisible();

  expect(violations).toEqual([]);
});

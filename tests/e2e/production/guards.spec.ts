import { spawnSync } from "node:child_process";

import { expect, test } from "@playwright/test";

// Spec 001, T030: what production hides (AC-7.5, FR-045), on a production-mode
// build of the app (HOMI_ENV=production, playwright.config.ts "production-mode").

test("AC-7.5 no developer pages or test sign-in in production", async ({ page }) => {
  // Developer pages, the deliberate-error page among them, and any address
  // under /dev: the app's own translated "page not found".
  for (const path of ["/dev/ui", "/dev/error", "/dev/session-expiry", "/dev/anything/else"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { name: "הדף לא נמצא" }), path).toBeVisible();
    // Still under the strict security policy (AC-7.4).
    expect(response?.headers()["content-security-policy"], path).toContain("default-src 'self'");
  }

  // The sign-in screen has no email and password form: Google only.
  await page.goto("/sign-in");
  await expect(page.getByRole("button", { name: "המשך עם Google" })).toBeVisible();
  await expect(page.locator("input[type=email], input[type=password]")).toHaveCount(0);
});

test("AC-7.5 the app refuses to start in production with a test password set", () => {
  test.setTimeout(60_000);
  const madeUp = "made-up-value-7f3e";
  const result = spawnSync("node_modules/.bin/next", ["start", "--port", "3199"], {
    env: {
      ...process.env,
      HOMI_ENV: "production",
      HOMI_DIST_DIR: ".next-production",
      TEST_USER_PASSWORD: madeUp,
    },
    encoding: "utf8",
    timeout: 50_000,
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("TEST_USER_PASSWORD: must not be set in production");
  // It names the setting, never its value.
  expect(`${result.stdout}${result.stderr}`).not.toContain(madeUp);
});

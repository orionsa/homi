import { expect, test } from "@playwright/test";

// Spec 001, T019: a production-mode build of the app (HOMI_ENV=production,
// playwright.config.ts "production-mode"). Completing Google sign-in needs a
// real Google account, so that step is in the manual checklist.

test("AC-1.6 production shows only Google", async ({ page }) => {
  await page.goto("/sign-in");
  const google = page.getByRole("button", { name: "המשך עם Google" });
  await expect(google).toBeVisible();
  await expect(page.getByLabel("אימייל")).toHaveCount(0);
  await expect(page.getByLabel("סיסמה")).toHaveCount(0);
  // The only other button is the language switch (spec 004): no other way to sign in.
  await expect(page.getByRole("button")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "English" })).toBeVisible();

  // Pressing it heads to Supabase's Google sign-in (stopped there: no real Google here).
  const authorize = page.waitForRequest((request) =>
    request.url().includes("/auth/v1/authorize?provider=google"),
  );
  await page.route("**/auth/v1/authorize**", (route) => route.abort());
  await google.click();
  const request = await authorize;
  expect(new URL(request.url()).searchParams.get("redirect_to")).toContain("/auth/callback");
});

test("AC-3.5 developer pages don't exist in production", async ({ page }) => {
  for (const path of ["/dev/ui", "/dev/error", "/dev/session-expiry"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }
});

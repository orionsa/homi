import { expect, test } from "@playwright/test";

// Spec 001, T018: the request proxy keeps signed-out visitors on the public
// addresses only (contracts/routes.md). Signing in and coming back is tested
// with the sign-in screen (T019, sign-in.spec.ts).

test("AC-1.1 protected page redirects to sign-in", async ({ page }) => {
  // "/" itself shows the public homepage since spec 004 (public-pages.spec.ts).
  await page.goto("/profile?tab=language");
  const url = new URL(page.url());
  expect(url.pathname).toBe("/sign-in");
  expect(url.searchParams.get("next")).toBe("/profile?tab=language");

  // Any address, even one that doesn't exist, needs sign-in first.
  await page.goto("/no-such-page");
  expect(new URL(page.url()).searchParams.get("next")).toBe("/no-such-page");
});

test("AC-1.1 public addresses stay reachable when signed out", async ({ page, request }) => {
  const health = await request.get("/api/health", { maxRedirects: 0 });
  expect(health.status()).toBe(200);
  await page.goto("/dev/ui");
  await expect(page).toHaveURL(/\/dev\/ui$/);
});

test("AC-1.1 the redirect is a same-site address that keeps the path", async ({ request }) => {
  const response = await request.get("/profile", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers().location).toBe("/sign-in?next=%2Fprofile");
});

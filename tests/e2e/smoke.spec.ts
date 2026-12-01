import { expect, test } from "@playwright/test";

// Proves the end-to-end setup itself (spec 001, T008): the production build
// starts, and each of the four projects really runs at phone size in its
// language (FR-032).
test("AC-2.1 e2e runs at phone size in he and en", async ({ page }, testInfo) => {
  const response = await page.goto("/api/health");
  expect(response?.status()).toBe(200);
  expect(await response?.json()).toEqual({ status: "ok" });

  const viewport = page.viewportSize();
  expect(viewport?.width).toBeLessThan(500);

  const expectedLocale = testInfo.project.use.locale;
  expect(["he-IL", "en-US"]).toContain(expectedLocale);
  expect(await page.evaluate(() => navigator.language)).toBe(expectedLocale);
});

import { expect, test } from "@playwright/test";

// Spec 001, T034: the component gallery doesn't exist in production, on a
// production-mode build (HOMI_ENV=production, playwright.config.ts
// "production-mode"). T030's guard test checks every developer address; this
// one checks the gallery's own switches don't reach production either.

test("AC-3.5 gallery not found in production", async ({ page }) => {
  const response = await page.goto("/dev/ui?lang=en&theme=dark&palette=rose");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "הדף לא נמצא" })).toBeVisible();
  // The switches change nothing: Hebrew, the device's theme, the default palette.
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
  await expect(page.locator("html")).toHaveClass(/\bsystem\b/);
  await expect(page.locator("html")).toHaveAttribute("data-palette", "teal");
});

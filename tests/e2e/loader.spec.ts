import { expect, test } from "@playwright/test";

// The Homi loader (src/ui/components/Loader.tsx), checked in the gallery.

test("loader: is announced and draws the mark", async ({ page }, testInfo) => {
  const hebrew = testInfo.project.use.locale === "he-IL";
  await page.goto("/dev/ui");
  const loader = page.getByRole("status").filter({ hasText: hebrew ? "בטעינה…" : "Loading…" });
  await expect(loader).toHaveCount(1);
  const roof = loader.locator("path").first();
  await expect(roof).toBeVisible();
  expect(await roof.evaluate((el) => getComputedStyle(el).animationName)).toBe("homi-roof");
});

test("loader: stays still when the device asks for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dev/ui");
  const svg = page.getByRole("status").locator("svg");
  const roof = svg.locator("path").first();
  expect(await roof.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  // The whole logo is shown, only fading gently.
  expect(await roof.evaluate((el) => getComputedStyle(el).strokeDasharray)).toBe("none");
  expect(await svg.evaluate((el) => getComputedStyle(el).animationName)).toBe("pulse");
});

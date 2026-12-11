import { expect, test, type Page } from "@playwright/test";

// Spec 001, T010: the theme on <html> (src/ui/theme.ts, src/ui/tokens.css).
// "system" follows the device's light or dark mode without a reload; "light"
// and "dark" ignore the device.

const LIGHT_BACKGROUND = "rgb(255, 255, 255)";
const DARK_BACKGROUND = "rgb(15, 17, 21)";

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("FR-012 theme system follows the device without reload; light and dark force it", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/dev/ui");
  await expect(page.locator("html")).toHaveClass(/\bsystem\b/);
  await expect(page.locator("html")).toHaveAttribute("data-palette", "teal");
  expect(await background(page)).toBe(LIGHT_BACKGROUND);

  // The device switches to dark: the page follows, with no reload.
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => background(page)).toBe(DARK_BACKGROUND);

  // A member who chose "light" (T022 sets this class from their profile).
  await page.evaluate(() => document.documentElement.classList.replace("system", "light"));
  await expect.poll(() => background(page)).toBe(LIGHT_BACKGROUND);

  // A member who chose "dark", on a device in light mode.
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.documentElement.classList.replace("light", "dark"));
  await expect.poll(() => background(page)).toBe(DARK_BACKGROUND);
});

test("FR-015 the accent palette on <html> changes the accent colour", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/dev/ui");
  const heading = page.getByRole("heading", { name: "Homi", exact: true });
  await expect(heading).toHaveCSS("color", "rgb(15, 118, 110)"); // teal
  await page.evaluate(() => document.documentElement.setAttribute("data-palette", "rose"));
  await expect(heading).toHaveCSS("color", "rgb(190, 18, 60)"); // rose
});

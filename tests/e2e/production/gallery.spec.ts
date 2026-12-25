import { expect, test } from "@playwright/test";

import { CURRENT_DESIGN, DESIGN_COOKIE } from "../../../src/lib/design-cookie";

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

test("012 AC-6.1 the cookie and the gallery's address change nothing in production", async ({
  page,
  context,
  baseURL,
}) => {
  const html = page.locator("html");
  const todaysDesign = async () => {
    await expect(html).toHaveAttribute("data-palette", "teal");
    await expect(html).not.toHaveAttribute("data-look", /.*/);
  };
  // Signed out, production shows today's design (the switch itself: src/lib/look.test.ts).
  await page.goto("/sign-in");
  await todaysDesign();

  // The gallery's address asks for a look: still "page not found", in today's design.
  const gallery = await page.goto("/dev/ui?look=night");
  expect(gallery?.status()).toBe(404);
  await todaysDesign();

  // The route that sets the design cookie doesn't exist here.
  const route = await page.request.get("/dev/ui/design?show=current", { maxRedirects: 0 });
  expect(route.status()).toBe(404);
  expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain(DESIGN_COOKIE);

  // The cookie sent anyway, with either value: nothing changes.
  for (const value of [CURRENT_DESIGN, "night"]) {
    await context.addCookies([{ name: DESIGN_COOKIE, value, url: baseURL! }]);
    await page.goto("/sign-in");
    await todaysDesign();
  }
});

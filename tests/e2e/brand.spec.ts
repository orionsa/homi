import { expect, test } from "@playwright/test";

// The browser-tab icon is the Homi logo (src/app/icon.svg, a copy of
// docs/brand/homi-icon.svg). Checked on the public sign-in page.
test("brand: pages link the Homi icon and it is served", async ({ page, request }) => {
  await page.goto("/sign-in");
  const href = await page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute("href");
  expect(href).toMatch(/^\/icon\.svg/);

  const response = await request.get(href ?? "");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/svg+xml");
  expect(await response.text()).toContain("<title>Homi</title>");
});

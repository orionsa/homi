import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

import { pngSize } from "../../src/ui/app-icons";
import { pageBackgrounds, rgb } from "./helpers";

// Spec 001, T035: installing Homi to a phone's home screen (US4). Installing
// on real phones is the manual step; these check everything the phones read.
// The sign-in page is used because it's what a signed-out phone opens.

type Manifest = {
  name: string;
  short_name: string;
  start_url: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; type: string; purpose: string }[];
};

/** The manifest's own colours stay today's until spec 012's T011. */
const MANIFEST_BACKGROUND = "#ffffff";

/** The manifest the page links to. */
async function linkedManifest(page: Page, request: APIRequestContext): Promise<Manifest> {
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBe("/manifest.webmanifest");
  const response = await request.get(href!);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/manifest+json");
  return (await response.json()) as Manifest;
}

/** Fetches an image and checks it's a PNG of this size. */
async function expectPng(request: APIRequestContext, url: string, size: number) {
  const response = await request.get(url);
  expect(response.status(), url).toBe(200);
  expect(response.headers()["content-type"], url).toBe("image/png");
  expect(pngSize(await response.body()), url).toEqual({ width: size, height: size });
}

test("AC-4.3 manifest is valid and opens standalone", async ({ page, request }, testInfo) => {
  const { light: LIGHT_BACKGROUND, dark: DARK_BACKGROUND } = pageBackgrounds(testInfo);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/sign-in");
  const manifest = await linkedManifest(page, request);
  expect(manifest).toMatchObject({
    name: "Homi",
    short_name: "Homi",
    start_url: "/",
    display: "standalone",
    background_color: MANIFEST_BACKGROUND,
    theme_color: MANIFEST_BACKGROUND,
  });
  for (const icon of manifest.icons) {
    expect(icon.type).toBe("image/png");
    await expectPng(request, icon.src, Number(icon.sizes.split("x")[0]));
  }

  // Opening from the home screen starts at "/", which shows the public
  // homepage, with its Sign in button, when signed out (spec 004).
  await page.goto(manifest.start_url);
  await expect(page.getByRole("link", { name: "כניסה", exact: true })).toBeVisible();

  // While loading, and in the phone's bar, the colour is the page's
  // background, in light and in dark.
  const themeColour = (mode: "light" | "dark") =>
    page
      .locator(`meta[name="theme-color"][media="(prefers-color-scheme: ${mode})"]`)
      .getAttribute("content");
  const pageBackground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await themeColour("light")).toBe(LIGHT_BACKGROUND);
  expect(await pageBackground()).toBe(rgb(LIGHT_BACKGROUND));
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await themeColour("dark")).toBe(DARK_BACKGROUND);
  await expect.poll(pageBackground).toBe(rgb(DARK_BACKGROUND));
});

test("AC-4.3 a member's chosen theme sets one bar colour", async ({ page }, testInfo) => {
  // The gallery's theme switch stands in for a member who chose dark.
  await page.goto("/dev/ui?theme=dark");
  const colours = page.locator('meta[name="theme-color"]');
  await expect(colours).toHaveCount(1);
  await expect(colours).toHaveAttribute("content", pageBackgrounds(testInfo).dark);
  await expect(colours).not.toHaveAttribute("media", /.*/);
});

test("AC-4.1 iOS home-screen metadata present", async ({ page, request }) => {
  await page.goto("/sign-in");
  const head = page.locator("head");
  await expect(head.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute(
    "content",
    "yes",
  );
  await expect(head.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
    "content",
    "Homi",
  );
  await expect(head.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute(
    "content",
    "default",
  );
  const icon = head.locator('link[rel="apple-touch-icon"]');
  await expect(icon).toHaveAttribute("sizes", "180x180");
  await expectPng(request, (await icon.getAttribute("href"))!, 180);
  // The browser-tab icon is still there too.
  await expect(head.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveCount(1);
});

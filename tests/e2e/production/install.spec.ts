import { expect, test } from "@playwright/test";

import { pngSize } from "../../../src/ui/app-icons";

// Spec 001, T035: Chrome on Android installs a site that is served securely
// and has a manifest with a name, a start address, standalone display and
// 192 and 512 px icons (web.dev "install criteria"; no service worker needed
// any more). Checked on a production-mode build, the way the app is served.

test("AC-4.2 Android install criteria met", async ({ page, request }) => {
  await page.goto("/sign-in");
  // A secure page: https in production; this local copy is http on localhost,
  // which browsers also treat as secure.
  expect(await page.evaluate(() => window.isSecureContext)).toBe(true);

  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = (await (await request.get(href!)).json()) as {
    name: string;
    short_name: string;
    start_url: string;
    display: string;
    background_color: string;
    theme_color: string;
    prefer_related_applications?: boolean;
    icons: { src: string; sizes: string; purpose: string }[];
  };
  expect(manifest.name).toBe("Homi");
  expect(manifest.short_name).toBe("Homi");
  expect(manifest.start_url).toBe("/");
  expect(manifest.display).toBe("standalone");
  expect(manifest.prefer_related_applications).toBeUndefined();
  // Today's white while the `look` switch is off (spec 012, AC-6.1).
  expect(manifest.background_color).toBe("#ffffff");
  expect(manifest.theme_color).toBe("#ffffff");

  for (const purpose of ["any", "maskable"]) {
    for (const size of [192, 512]) {
      const icon = manifest.icons.find(
        (candidate) => candidate.purpose === purpose && candidate.sizes === `${size}x${size}`,
      );
      expect(icon, `${purpose} ${size}`).toBeDefined();
      const response = await request.get(icon!.src);
      expect(response.status(), icon!.src).toBe(200);
      expect(pngSize(await response.body()), icon!.src).toEqual({ width: size, height: size });
    }
  }
});

/**
 * Makes the home-screen icons (public/icons/, src/app/apple-icon.png) from the Homi logo drawings in
 * docs/brand/ (spec 001, T035, research R7). Which files, sizes and drawings:
 * src/ui/app-icons.ts. The PNG files are committed; run
 * this again only when the logo changes:
 *
 *   npm run icons
 *
 * It draws each SVG at the exact size in the Chromium that the end-to-end
 * tests already use, so no image library is needed.
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { APP_ICONS } from "../src/ui/app-icons.ts";

async function main(): Promise<void> {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    for (const icon of APP_ICONS) {
      const svg = readFileSync(icon.source).toString("base64");
      await page.setViewportSize({ width: icon.size, height: icon.size });
      await page.setContent(
        `<body style="margin:0"><img src="data:image/svg+xml;base64,${svg}" ` +
          `width="${icon.size}" height="${icon.size}" style="display:block"></body>`,
      );
      await page.locator("img").evaluate((img: HTMLImageElement) => img.decode());
      // Transparent where the drawing is (the rounded tile's corners).
      const png = await page.screenshot({ omitBackground: true });
      mkdirSync(dirname(icon.file), { recursive: true });
      writeFileSync(icon.file, png);
      console.log(`${icon.file} (${icon.size} × ${icon.size})`);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}

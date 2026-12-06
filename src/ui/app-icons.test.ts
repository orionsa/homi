import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { APP_ICONS, APPLE_TOUCH_ICON, iconUrl, MANIFEST_ICONS, pngSize } from "./app-icons";

describe("home-screen icons", () => {
  it("AC-4.2 every icon file exists at its size (run `npm run icons` after changing the logo)", () => {
    for (const icon of APP_ICONS) {
      expect(pngSize(readFileSync(icon.file)), icon.file).toEqual({
        width: icon.size,
        height: icon.size,
      });
    }
  });

  it("AC-4.2 the manifest has 192 and 512 px icons, each also maskable", () => {
    const sizes = (purpose: string) =>
      MANIFEST_ICONS.filter((icon) => icon.purpose === purpose).map((icon) => icon.size);
    expect(sizes("any")).toEqual([192, 512]);
    expect(sizes("maskable")).toEqual([192, 512]);
  });

  it("AC-4.1 the iPhone icon is 180 px and full-bleed", () => {
    expect(APPLE_TOUCH_ICON.size).toBe(180);
    expect(APPLE_TOUCH_ICON.source).toBe("docs/brand/homi-icon-maskable.svg");
  });

  it("manifest icons are served from /icons/", () => {
    expect(MANIFEST_ICONS.map(iconUrl)).toContain("/icons/icon-192.png");
  });

  it("pngSize reads a PNG's size and refuses anything else", () => {
    expect(pngSize(new TextEncoder().encode("<svg></svg> not a png at all"))).toBeNull();
  });
});

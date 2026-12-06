import type { MetadataRoute } from "next";

import { iconUrl, MANIFEST_ICONS, themeBackgrounds } from "@/ui";

/**
 * The web app manifest, served at /manifest.webmanifest (spec 001, US4, T035;
 * research R7). It's what lets a phone install Homi to its home screen: the
 * name, the icons (made by `npm run icons`), and opening full-screen
 * ("standalone", no browser bars) at the home screen, which sends signed-out
 * people to sign-in.
 *
 * A manifest has one loading colour, so it's the light page background, as
 * for a phone in light mode before anyone signs in. Once the page loads, the
 * root layout's theme colour follows the member's theme (src/app/layout.tsx).
 * Chrome no longer needs a service worker to install an app, so there's none
 * yet (spec 003 adds one for notifications).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Homi",
    short_name: "Homi",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: themeBackgrounds.light,
    theme_color: themeBackgrounds.light,
    icons: MANIFEST_ICONS.map((icon) => ({
      src: iconUrl(icon),
      sizes: `${icon.size}x${icon.size}`,
      type: "image/png",
      purpose: icon.purpose,
    })),
  };
}

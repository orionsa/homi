import type { MetadataRoute } from "next";

import { getDesign } from "@/lib/look";
import { defaultLook, iconUrl, lookBackgrounds, MANIFEST_ICONS, themeBackgrounds } from "@/ui";

/** Made for each request, so it follows the `look` switch without a new deploy (spec 012). */
export const dynamic = "force-dynamic";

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
 * In the new look it's Ocean's, whatever the house's look: the browser asks
 * for this file without saying who's signed in (spec 012, AC-1.6).
 * Chrome no longer needs a service worker to install an app, so there's none
 * yet (spec 003 adds one for notifications).
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const design = await getDesign();
  const { light } = design.kind === "look" ? lookBackgrounds[defaultLook] : themeBackgrounds;
  return {
    id: "/",
    name: "Homi",
    short_name: "Homi",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: light,
    theme_color: light,
    icons: MANIFEST_ICONS.map((icon) => ({
      src: iconUrl(icon),
      sizes: `${icon.size}x${icon.size}`,
      type: "image/png",
      purpose: icon.purpose,
    })),
  };
}

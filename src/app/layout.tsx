import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { directionOf } from "@/i18n/locale";
import { getMembership } from "@/lib/auth";
import { currentGalleryPreview } from "@/lib/gallery-preview";
import { getDesign } from "@/lib/look";
import {
  DesignProvider,
  DirectionProvider,
  fontVariables,
  htmlDesignAttributes,
  themeColors,
  Toaster,
} from "@/ui";

import "./globals.css";

export const metadata: Metadata = {
  title: "Homi",
  applicationName: "Homi",
  // Added to an iPhone's home screen (AC-4.1): the name under the icon and
  // opening full-screen with the normal status bar. The icon is
  // src/app/apple-icon.png (Next.js links it, like icon.svg for the browser
  // tab). Android reads the manifest instead (src/app/manifest.ts).
  appleWebApp: { capable: true, title: "Homi", statusBarStyle: "default" },
  // Next.js writes the newer "mobile-web-app-capable"; iPhones before iOS 16.4
  // only know Apple's own name for it.
  other: { "apple-mobile-web-app-capable": "yes" },
};

// The phone's bar colour (and the installed app's frame) matches the page:
// the member's theme, or the device's mode when it follows the device (AC-4.3).
export async function generateViewport(): Promise<Viewport> {
  const membership = await getMembership();
  const preview = await currentGalleryPreview();
  return { themeColor: themeColors(preview.theme ?? membership?.member.theme, await getDesign()) };
}

// Root layout. Language, direction, theme and design are set on <html> on the
// server, so the first paint is already right (AC-1.3); no flash. Signed in:
// the member's language and theme. Before sign-in: Hebrew, and the device's
// light or dark mode. The design is a look (spec 012), or today's design in
// the house's accent palette: src/lib/look.ts decides. The component gallery's
// switches override them, outside production (src/lib/gallery-preview.ts).
export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const dir = directionOf(locale);
  const membership = await getMembership();
  const preview = await currentGalleryPreview();
  const design = await getDesign();
  const { className, ...designAttributes } = htmlDesignAttributes(
    preview.theme ?? membership?.member.theme,
    design,
  );
  const common = await getTranslations("common");
  return (
    <html lang={locale} dir={dir} className={`${fontVariables} ${className}`} {...designAttributes}>
      <body>
        {/* Gives client components (such as the error page) the same language and texts. */}
        <NextIntlClientProvider>
          <DirectionProvider dir={dir}>
            <DesignProvider design={design}>
              {children}
              {/* Where messages from toast() appear, on every page. */}
              <Toaster label={common("notification")} regionLabel={common("notifications")} />
            </DesignProvider>
          </DirectionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

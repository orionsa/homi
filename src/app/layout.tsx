import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import type { ReactNode } from "react";

import { directionOf } from "@/i18n/locale";
import { DirectionProvider, fontVariables, htmlThemeAttributes } from "@/ui";

import "./globals.css";

export const metadata: Metadata = {
  title: "Homi",
};

// Root layout. Language, direction, theme and accent palette are set on
// <html> on the server, so the first paint is already right (AC-1.3); no
// flash. Before sign-in: the browser's language, the device's light or dark
// mode, and the default palette. The member's language and theme come in
// T022; the house's palette with spec 002.
export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const dir = directionOf(locale);
  const theme = htmlThemeAttributes();
  return (
    <html
      lang={locale}
      dir={dir}
      className={`${fontVariables} ${theme.className}`}
      data-palette={theme["data-palette"]}
    >
      <body>
        {/* Gives client components (such as the error page) the same language and texts. */}
        <NextIntlClientProvider>
          <DirectionProvider dir={dir}>{children}</DirectionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

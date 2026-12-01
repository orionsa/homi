import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import type { ReactNode } from "react";

import { directionOf } from "@/i18n/locale";

export const metadata: Metadata = {
  title: "Homi",
};

// Root layout. Language and direction are set on <html> on the server, so the
// first paint is already right-to-left for Hebrew (AC-1.3); no flash. Before
// sign-in they follow the browser; the member's saved language comes in T022,
// and the theme class in T010.
export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} dir={directionOf(locale)}>
      <body>
        {/* Gives client components (such as the error page) the same language and texts. */}
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}

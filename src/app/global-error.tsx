"use client";

import { useSyncExternalStore } from "react";

import { defaultLocale, directionOf, pickLocale, type Locale } from "@/i18n/locale";
import en from "../../messages/en.json";
import he from "../../messages/he.json";

const errorTexts: Record<Locale, typeof en.errors> = { he: he.errors, en: en.errors };

const noSubscription = () => () => {};

/**
 * Last-resort error page, used only when the root layout itself fails
 * (AC-7.7, FR-047). It replaces the whole document, so the language provider
 * isn't available: the language comes from the browser's own preferences,
 * Hebrew until the page is running in the browser.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  const locale = useSyncExternalStore(
    noSubscription,
    () => pickLocale(navigator.languages),
    () => defaultLocale,
  );
  const t = errorTexts[locale];
  return (
    <html lang={locale} dir={directionOf(locale)}>
      <body>
        <title>{t.title}</title>
        <main>
          <h1>{t.title}</h1>
          <p>{t.body}</p>
          <button type="button" onClick={() => retry()}>
            {t.retry}
          </button>
        </main>
      </body>
    </html>
  );
}

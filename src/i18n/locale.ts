/**
 * The app's languages and how one is chosen (spec 001, AC-1.3, research R4).
 *
 * Signed in, the member's saved language (src/i18n/request.ts). Before
 * sign-in, or without a house, the visitor's choice from the language switch
 * (src/i18n/visitor-language.ts), else Hebrew, whatever the browser prefers.
 */

export const locales = ["he", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "he";

export type Direction = "rtl" | "ltr";

/** Hebrew reads right-to-left, English left-to-right. */
export function directionOf(locale: Locale): Direction {
  return locale === "he" ? "rtl" : "ltr";
}

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

/**
 * Picks our language from a list of language tags in the browser's order of
 * preference (`navigator.languages`): the first one that is Hebrew or English
 * wins, whatever its region ("en-GB" counts as English). Nothing we support,
 * or no list at all, gives Hebrew. Used only by the last-resort error screen
 * (src/app/global-error.tsx), which can't know who is signed in.
 */
export function pickLocale(preferences: readonly string[]): Locale {
  for (const tag of preferences) {
    const language = tag.trim().toLowerCase().split("-")[0] ?? "";
    // "iw" is the old code for Hebrew; some systems still send it.
    if (language === "he" || language === "iw") return "he";
    if (language === "en") return "en";
  }
  return defaultLocale;
}

/**
 * The app's languages and how one is chosen (spec 001, AC-1.3, research R4).
 *
 * Before sign-in the language comes from the browser's preferences (the
 * Accept-Language header); after sign-in it will come from the member's saved
 * language (T022). Hebrew is the default.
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
 * preference (for example `navigator.languages`): the first one that is
 * Hebrew or English wins, whatever its region ("en-GB" counts as English).
 * Nothing we support, or no list at all, gives Hebrew.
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

/**
 * Reads an Accept-Language header, for example "en-US,en;q=0.9,he;q=0.8",
 * into language tags ordered by preference. Tags with q=0 mean "not
 * acceptable" and are dropped; "*" is ignored.
 */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  if (!header) return [];
  const entries: { tag: string; quality: number; position: number }[] = [];
  header.split(",").forEach((part, position) => {
    const [rawTag, ...params] = part.split(";");
    const tag = rawTag?.trim() ?? "";
    if (tag === "" || tag === "*") return;
    let quality = 1;
    for (const param of params) {
      const [key, value] = param.split("=").map((s) => s.trim());
      if (key === "q") {
        const parsed = Number(value);
        quality = Number.isFinite(parsed) ? parsed : 0;
      }
    }
    if (quality > 0) entries.push({ tag, quality, position });
  });
  // Highest quality first; equal qualities keep the header's order.
  entries.sort((a, b) => b.quality - a.quality || a.position - b.position);
  return entries.map((entry) => entry.tag);
}

/** The language for a visitor who isn't signed in, from their browser's header. */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale {
  return pickLocale(parseAcceptLanguage(header));
}

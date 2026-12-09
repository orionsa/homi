import { cookies } from "next/headers";

import { isLocale, type Locale } from "./locale";

/**
 * The language a visitor chose before signing in (spec 004, AC-4.1): kept in
 * a cookie, since there's no member yet to save it on. It applies to every
 * screen without a member language: the homepage, privacy page, sign-in and
 * the screens for people without a house. Once someone is a member, their
 * saved language wins (src/i18n/request.ts).
 */
export const VISITOR_LANGUAGE_COOKIE = "homi-language";

/** A year: a visitor who comes back later still gets their language. */
export const VISITOR_LANGUAGE_MAX_AGE = 60 * 60 * 24 * 365;

/** The visitor's chosen language, or nothing if they haven't chosen (or the cookie is unknown). */
export async function visitorLanguage(): Promise<Locale | undefined> {
  const value = (await cookies()).get(VISITOR_LANGUAGE_COOKIE)?.value;
  return value && isLocale(value) ? value : undefined;
}

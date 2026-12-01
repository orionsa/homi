import { getRequestConfig } from "next-intl/server";
import { headers } from "next/headers";

import { getMembership } from "@/lib/auth";

import { localeFromAcceptLanguage, type Locale } from "./locale";

/**
 * next-intl's per-request settings (research R4): which language this request
 * uses and its messages. Found by the next-intl plugin in next.config.ts.
 *
 * A member's saved language wins (AC-1.4), on every device. Before sign-in,
 * or without a house, it comes from the browser's Accept-Language header.
 */
export default getRequestConfig(async () => {
  const membership = await getMembership();
  const locale: Locale =
    membership?.member.language ??
    localeFromAcceptLanguage((await headers()).get("accept-language"));
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});

import { getRequestConfig } from "next-intl/server";
import { headers } from "next/headers";

import { localeFromAcceptLanguage, type Locale } from "./locale";

/**
 * next-intl's per-request settings (research R4): which language this request
 * uses and its messages. Found by the next-intl plugin in next.config.ts.
 *
 * Before sign-in the language comes from the browser's Accept-Language
 * header. The member's saved language takes over once sign-in exists (T022).
 */
export default getRequestConfig(async () => {
  const locale: Locale = localeFromAcceptLanguage((await headers()).get("accept-language"));
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});

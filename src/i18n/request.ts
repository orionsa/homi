import { getRequestConfig } from "next-intl/server";

import { getMembership } from "@/lib/auth";
import { currentGalleryPreview } from "@/lib/gallery-preview";

import { defaultLocale, type Locale } from "./locale";

/**
 * next-intl's per-request settings (research R4): which language this request
 * uses and its messages. Found by the next-intl plugin in next.config.ts.
 *
 * A member's saved language wins (AC-1.4), on every device. Before sign-in,
 * or without a house, it's Hebrew, whatever the browser's language
 * (product owner, 2026-12-02; docs/product/ui-ux.md "Language and layout").
 * The one exception is the component gallery's language switch, outside
 * production (src/lib/gallery-preview.ts).
 */
export default getRequestConfig(async () => {
  const preview = await currentGalleryPreview();
  const membership = await getMembership();
  const locale: Locale = preview.locale ?? membership?.member.language ?? defaultLocale;
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});

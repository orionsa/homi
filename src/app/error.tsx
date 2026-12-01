"use client";

import { useTranslations } from "next-intl";

/**
 * Shown when a page fails unexpectedly (AC-7.7, FR-047). A friendly,
 * translated message and a way to try again; never the error itself, which
 * may contain technical or personal details. The server logs the error.
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("errors");
  return (
    <main>
      <h1>{t("title")}</h1>
      <p>{t("body")}</p>
      <button type="button" onClick={() => retry()}>
        {t("retry")}
      </button>
    </main>
  );
}

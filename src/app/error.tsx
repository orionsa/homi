"use client";

import { useTranslations } from "next-intl";

import { Button, CenteredCard, Text, useDesign } from "@/ui";

/**
 * Shown when a page fails unexpectedly (AC-7.7, FR-047). A friendly,
 * translated message and a way to try again; never the error itself, which
 * may contain technical or personal details. The server logs the error.
 * Drawn with the shared pieces in the new look (spec 012), plain in today's
 * design.
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("errors");
  const design = useDesign();
  if (design.kind === "look") {
    return (
      <CenteredCard>
        <Text variant="title" as="h1">
          {t("title")}
        </Text>
        <Text>{t("body")}</Text>
        <Button fullWidth onClick={() => retry()}>
          {t("retry")}
        </Button>
      </CenteredCard>
    );
  }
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

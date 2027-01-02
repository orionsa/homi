"use client";

import { useTranslations } from "next-intl";

import { Text } from "@/ui";

/** Step 5 (spec 015, AC-3.1): what will be imported. The preview itself comes with the next task. */
export function PreviewStep() {
  const t = useTranslations("import");
  return (
    <>
      <Text variant="subtitle" as="h2">
        {t("previewTitle")}
      </Text>
      <Text tone="muted">{t("comingNext")}</Text>
    </>
  );
}

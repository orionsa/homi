import { getTranslations } from "next-intl/server";

import { ArrowLeft, ArrowRight, Button, IconButton, Text } from "@/ui";

// Temporary home page: proves the app runs in the visitor's language, the
// device's light or dark mode and the accent colour, and shows the first
// components (T011). Replaced by the placeholder home screen in T021.
export default async function HomePage() {
  const t = await getTranslations("home");
  return (
    <main className="flex flex-col gap-4 p-4">
      <Text variant="display" tone="accent">
        Homi
      </Text>
      <Text tone="muted">{t("tagline")}</Text>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary">{t("demo.primary")}</Button>
        <Button variant="secondary">{t("demo.secondary")}</Button>
        <Button variant="ghost">{t("demo.ghost")}</Button>
        <Button variant="danger">{t("demo.danger")}</Button>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" icon={ArrowLeft}>
          {t("demo.back")}
        </Button>
        <IconButton icon={ArrowRight} label={t("demo.next")} variant="primary" />
      </div>
    </main>
  );
}

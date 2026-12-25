import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { getDesign } from "@/lib/look";
import { Button, CenteredCard, Text } from "@/ui";

/**
 * Shown for any address the app doesn't have (contracts/routes.md), translated.
 * Drawn with the shared pieces in the new look (spec 012), plain in today's design.
 */
export default async function NotFound() {
  const t = await getTranslations("notFound");
  const design = await getDesign();
  if (design.kind === "look") {
    return (
      <CenteredCard>
        <Text variant="title" as="h1">
          {t("title")}
        </Text>
        <Text>{t("body")}</Text>
        <Button fullWidth href="/">
          {t("home")}
        </Button>
      </CenteredCard>
    );
  }
  return (
    <main>
      <h1>{t("title")}</h1>
      <p>{t("body")}</p>
      <Link href="/">{t("home")}</Link>
    </main>
  );
}

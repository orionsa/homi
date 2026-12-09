import { getTranslations } from "next-intl/server";

import { ArrowLeft, Button, Card, Text } from "@/ui";

import { moneyPage } from "../money-server";

/**
 * Money settings (spec 003; contracts/routes.md `/money/settings`): links to
 * the house's categories, its stores and "Deleted".
 */
export default async function MoneySettingsPage() {
  await moneyPage();
  const t = await getTranslations("money");
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href="/money" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <Text variant="title" as="h1">
        {t("settingsPage.title")}
      </Text>
      <Card as="section">
        <div className="flex flex-col items-start gap-3">
          <Text tone="muted">{t("settingsPage.categoriesText")}</Text>
          <Button href="/money/settings/categories" variant="secondary">
            {t("settingsPage.categories")}
          </Button>
        </div>
      </Card>
      <Card as="section">
        <div className="flex flex-col items-start gap-3">
          <Text tone="muted">{t("settingsPage.storesText")}</Text>
          <Button href="/money/settings/stores" variant="secondary">
            {t("settingsPage.stores")}
          </Button>
        </div>
      </Card>
      <Card as="section">
        <div className="flex flex-col items-start gap-3">
          <Text tone="muted">{t("settingsPage.deletedText")}</Text>
          <Button href="/money/settings/deleted" variant="secondary">
            {t("settingsPage.deleted")}
          </Button>
        </div>
      </Card>
    </main>
  );
}

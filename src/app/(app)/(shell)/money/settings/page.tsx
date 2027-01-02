import { getTranslations } from "next-intl/server";

import { isReleased } from "@/lib/release";
import { Button, Card, Text } from "@/ui";

import { MoneyScreen } from "../MoneyScreen";

import { moneyPage } from "../money-server";

/**
 * Money settings (spec 003; contracts/routes.md `/money/settings`): links to
 * the house's categories, its stores and "Deleted", and, while the
 * `dashboard` switch is released, Budgets (spec 009, AC-1.1), and while
 * `export` is, "Export to Google Sheets" (spec 011, AC-1.1), and while
 * `import` is, "Import from Google Sheets" (spec 015).
 */
export default async function MoneySettingsPage() {
  await moneyPage();
  const t = await getTranslations("money");
  const tExport = await getTranslations("export");
  const budgets = await isReleased("dashboard");
  const exporting = await isReleased("export");
  const tImport = await getTranslations("import");
  const importing = await isReleased("import");
  return (
    <MoneyScreen title={t("settingsPage.title")} section="settings">
      {budgets ? (
        <Card as="section">
          <div className="flex flex-col items-start gap-3">
            <Text tone="muted">{t("settingsPage.budgetsText")}</Text>
            <Button href="/money/settings/budgets" variant="secondary">
              {t("settingsPage.budgets")}
            </Button>
          </div>
        </Card>
      ) : null}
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
      {exporting ? (
        <Card as="section">
          <div className="flex flex-col items-start gap-3">
            <Text tone="muted">{tExport("rowText")}</Text>
            <Button href="/money/export" variant="secondary">
              {tExport("row")}
            </Button>
          </div>
        </Card>
      ) : null}
      {importing ? (
        <Card as="section">
          <div className="flex flex-col items-start gap-3">
            <Text tone="muted">{tImport("rowText")}</Text>
            <Button href="/money/import" variant="secondary">
              {tImport("row")}
            </Button>
          </div>
        </Card>
      ) : null}
    </MoneyScreen>
  );
}

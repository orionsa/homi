import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { requireReleased } from "@/lib/release";
import { Button, Card, Text } from "@/ui";

import { moneyPage } from "../money-server";
import { MoneyScreen } from "../MoneyScreen";
import { canChooseSpreadsheet } from "./import-server";

/**
 * Import from Google Sheets (spec 015, AC-1.1; contracts/import.md
 * `/money/import`): what Homi does with the spreadsheet, and the way to
 * Google's file chooser. Behind the `finance` and `import` switches.
 * `?connect=cancelled` is where a visit that chose nothing ends, and
 * `?connect=again` where one whose access is over does (AC-7.3).
 */
export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ connect?: string | string[] }>;
}) {
  const { member } = await moneyPage();
  await requireReleased("import");
  if (member.role === "kid") notFound();
  const t = await getTranslations("import");
  const { connect } = await searchParams;
  return (
    <MoneyScreen title={t("title")} section="settings" back="/money/settings" form>
      <Card as="section">
        <div className="flex flex-col gap-3">
          <Text>{t("what")}</Text>
          <Text>{t("readsOnly")}</Text>
          <Text>{t("access")}</Text>
        </div>
      </Card>
      {canChooseSpreadsheet() ? (
        <Card as="section">
          <div className="flex flex-col items-start gap-3">
            {connect === "cancelled" ? <Text>{t("cancelled")}</Text> : null}
            {connect === "again" ? <Text>{t("again")}</Text> : null}
            <Text tone="muted">{t("googleScreen")}</Text>
            {/* Out of the app: this address sends the person to Google. */}
            <Button href="/google/connect?for=import" external="same-tab">
              {t("choose")}
            </Button>
          </div>
        </Card>
      ) : (
        <Text tone="muted">{t("notSetUp")}</Text>
      )}
    </MoneyScreen>
  );
}

import { getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";

import { requireReleased } from "@/lib/release";
import { Button, Card, Text } from "@/ui";

import { moneyPage } from "../../money-server";
import { MoneyScreen } from "../../MoneyScreen";
import { leaveImportAction } from "../actions";
import { IMPORT_PATH, readChosenSpreadsheet } from "../import-server";

/**
 * The spreadsheet the adult chose (spec 015, AC-1.1, AC-7.3;
 * contracts/import.md `/money/import/new`). For now its name and its tabs;
 * the steps of the import come here in T008. Without access to a spreadsheet
 * it goes back to the screen that starts one.
 */
export default async function NewImportPage() {
  const { member } = await moneyPage();
  await requireReleased("import");
  if (member.role === "kid") notFound();
  const chosen = await readChosenSpreadsheet(member.id);
  if (chosen.kind === "none") redirect(`${IMPORT_PATH}?connect=again`);
  const t = await getTranslations("import");
  return (
    <MoneyScreen title={t("title")} section="settings" back={IMPORT_PATH} form>
      <Card as="section" labelledBy="import-file">
        <div className="flex flex-col items-start gap-3">
          {chosen.kind === "ok" ? (
            <>
              <Text tone="muted">{t("chosen")}</Text>
              <Text variant="subtitle" as="h2" id="import-file">
                <bdi>{chosen.name}</bdi>
              </Text>
              <Text>{t("tabs", { count: chosen.tabs.length })}</Text>
              <ul className="flex flex-col gap-1">
                {chosen.tabs.map((tab) => (
                  <li key={tab.id}>
                    <Text>
                      <bdi>{tab.title}</bdi>
                      {tab.hidden ? ` ${t("hiddenTab")}` : ""}
                    </Text>
                  </li>
                ))}
              </ul>
              <Text tone="muted">{t("comingNext")}</Text>
            </>
          ) : (
            <>
              <Text variant="subtitle" as="h2" id="import-file">
                {t("cantRead")}
              </Text>
              <Text>{t(chosen.kind)}</Text>
            </>
          )}
          {chosen.kind === "unavailable" ? (
            <Button href={`${IMPORT_PATH}/new`} external="same-tab">
              {t("tryAgain")}
            </Button>
          ) : null}
          <Button href="/google/connect?for=import" external="same-tab" variant="secondary">
            {t("chooseAnother")}
          </Button>
          <form action={leaveImportAction}>
            <Button type="submit" variant="secondary">
              {t("leave")}
            </Button>
          </form>
        </div>
      </Card>
    </MoneyScreen>
  );
}

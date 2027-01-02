import { getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { requireReleased } from "@/lib/release";
import { Button, Card, Text } from "@/ui";

import { moneyPage } from "../../money-server";
import { MoneyScreen } from "../../MoneyScreen";
import { leaveImportAction } from "../actions";
import { IMPORT_PATH, readChosenSpreadsheet } from "../import-server";
import { importHouse } from "./import-house";
import { ImportSteps } from "./ImportSteps";

/** Saving 1,000 rows from a slow connection can take longer than the usual limit. */
export const maxDuration = 60;

/**
 * Importing from the spreadsheet the adult chose (spec 015, AC-1.1, AC-7.3;
 * contracts/import.md `/money/import/new`): the steps, or why it can't be read.
 * Without access to a spreadsheet it goes back to the screen that starts one.
 */
export default async function NewImportPage() {
  const { user, member, house } = await moneyPage();
  await requireReleased("import");
  if (member.role === "kid") notFound();
  const chosen = await readChosenSpreadsheet(member.id);
  if (chosen.kind === "none") redirect(`${IMPORT_PATH}?connect=again`);
  const t = await getTranslations("import");
  const title = t("title");
  if (chosen.kind === "ok" && chosen.tabs.length > 0) {
    const { fileId, name, tabs } = chosen;
    const inHomi = await withUserTransaction(user, (tx) => importHouse(tx, member.id));
    return (
      <MoneyScreen title={title} section="settings" back={IMPORT_PATH} form>
        {/* Another spreadsheet starts again from nothing. */}
        <ImportSteps
          key={fileId}
          file={{ fileId, name, tabs }}
          today={todayIn(house.timeZone)}
          house={inHomi}
        />
      </MoneyScreen>
    );
  }
  const problem = chosen.kind === "ok" ? "noTabs" : chosen.kind;
  return (
    <MoneyScreen title={title} section="settings" back={IMPORT_PATH} form>
      <Card as="section" labelledBy="import-file">
        <div className="flex flex-col items-start gap-3">
          <Text variant="subtitle" as="h2" id="import-file">
            {t("cantRead")}
          </Text>
          <Text>{t(`problems.${problem}`)}</Text>
          {problem === "unavailable" ? (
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

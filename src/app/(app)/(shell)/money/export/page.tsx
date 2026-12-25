import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { parseEnv } from "@/lib/env";
import { formatDate, formatMonth } from "@/lib/format";
import type { Month } from "@/lib/months";
import { requireReleased } from "@/lib/release";
import { localDayAndTime } from "@/lib/zoned-time";
import { getExportScreen, googleSettings, MAX_MONTHS } from "@/modules/google";
import { Card, Text } from "@/ui";

import { moneyPage } from "../money-server";
import { MoneyScreen } from "../MoneyScreen";
import { ExportNow } from "./ExportNow";
import { ExportPanel } from "./ExportPanel";
import { KeepUpToDate } from "./KeepUpToDate";

/** Seconds. For "Export now", whose work goes on after its answer (research R8). */
export const maxDuration = 300;

/**
 * Export to Google Sheets (spec 011, User Story 1; contracts/routes.md
 * `/money/export`): what's exported, where, and what Homi can see, then the
 * person's own Google account, "Export now", the latest spreadsheet, and
 * "Keep it up to date" (User Stories 3 and 4). Behind the `finance` and
 * `export` switches.
 * `?connect=cancelled` is where a connection that wasn't made ends (AC-1.3).
 */
export default async function ExportPage({
  searchParams,
}: {
  searchParams: Promise<{ connect?: string | string[] }>;
}) {
  const { user, member, house } = await moneyPage();
  await requireReleased("export");
  if (member.role === "kid") notFound();
  const t = await getTranslations("export");
  const settings = googleSettings(parseEnv(process.env));
  const screen = settings
    ? await withUserTransaction(user, (tx) => getExportScreen(tx, settings))
    : null;
  const latest = screen?.latest ?? null;
  // Homi stopped it because it's gone: its link and its switch lead nowhere (AC-4.1).
  const missing = latest !== null && latest.stoppedAt !== null && latest.lastResult === "gone";

  return (
    <MoneyScreen title={t("title")} section="settings" back="/money/settings" form>
      <Card as="section">
        <div className="flex flex-col gap-3">
          <Text>{t("what")}</Text>
          <Text>{t("where")}</Text>
          <Text>{t("access")}</Text>
        </div>
      </Card>
      {screen ? (
        <ExportPanel
          email={screen.connected?.email ?? null}
          accessLost={screen.accessLost}
          cancelled={(await searchParams).connect === "cancelled"}
        />
      ) : (
        <Text tone="muted">{t("notSetUp")}</Text>
      )}
      {screen?.connected && (screen.money.kind === "ok" || screen.running || latest !== null) ? (
        <ExportNow
          canExport={screen.money.kind === "ok"}
          running={screen.running}
          updating={screen.updating}
          kept={latest?.keepUpToDate ?? false}
          lastExport={screen.lastExport}
          latestUrl={missing ? null : (latest?.url ?? null)}
          missing={missing}
        />
      ) : null}
      {latest && !missing ? (
        <KeepUpToDate
          on={latest.keepUpToDate}
          worked={latest.lastResult === "ok"}
          updatedAt={
            latest.lastRefreshedAt && {
              date: formatDate(latest.lastRefreshedAt, house.timeZone),
              time: localDayAndTime(latest.lastRefreshedAt, house.timeZone).time,
            }
          }
        />
      ) : null}
      {screen?.money.kind === "nothing" ? <Text tone="muted">{t("nothing")}</Text> : null}
      {screen?.money.kind === "too_long" ? (
        <Text>
          {t("tooLong", {
            month: monthWithFullYear(screen.money.firstMonth, member.language),
            years: MAX_MONTHS / 12,
          })}
        </Text>
      ) : null}
    </MoneyScreen>
  );
}

/** "March 0026", where `formatMonth` says "March 26": the year is what's wrong. */
function monthWithFullYear(month: Month, language: string): string {
  return formatMonth(`2000-${month.slice(5)}`, language).replace("2000", month.slice(0, 4));
}

import { useTranslations } from "next-intl";

import { formatDate } from "@/lib/format";
import { localDayAndTime } from "@/lib/zoned-time";
import type { CalendarProgress, CalendarScreen } from "@/modules/google";
import { Button, Card, Text } from "@/ui";

import { SyncProgress } from "./SyncProgress";

/**
 * The person's Google account on the Google Calendar screen (spec 013,
 * AC-1.2, AC-1.3, AC-1.6): connected as whom and how it's going, or "Not
 * connected" with the way to connect.
 */
export function CalendarPanel({
  screen,
  timeZone,
  cancelled,
}: {
  screen: CalendarScreen;
  /** The house's: every time here is on its clocks. */
  timeZone: string;
  /** Back from Google without a connection. */
  cancelled: boolean;
}) {
  const t = useTranslations("googleCalendar");
  const { connected } = screen;
  return (
    <Card as="section" labelledBy="calendar-account">
      <div className="flex flex-col items-start gap-3">
        <Text variant="subtitle" as="h2" id="calendar-account">
          {t("account")}
        </Text>
        {connected ? (
          <>
            {/* A long address goes on to the next line, never past the card. */}
            <div className="max-w-full wrap-anywhere">
              <Text>{t("connectedAs", { email: connected.email })}</Text>
            </div>
            <SyncProgress going={connected.progress.state === "first"}>
              <Progress progress={connected.progress} timeZone={timeZone} />
            </SyncProgress>
          </>
        ) : (
          <>
            <Text>{t("notConnected")}</Text>
            {cancelled ? <Text tone="muted">{t("cancelled")}</Text> : null}
            {/* Out of the app: this address sends the person to Google. */}
            <Button href="/google/connect?for=calendar" external="same-tab">
              {t("connect")}
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

function Progress({ progress, timeZone }: { progress: CalendarProgress; timeZone: string }) {
  const t = useTranslations("googleCalendar");
  const at = (moment: Date) => ({
    date: formatDate(moment, timeZone),
    time: localDayAndTime(moment, timeZone).time,
  });
  if (progress.state === "first") return <Text>{t("first")}</Text>;
  if (progress.state === "worked") return <Text tone="muted">{t("worked", at(progress.at))}</Text>;
  return (
    <>
      <Text>{t("failing", at(progress.since))}</Text>
      {progress.workedAt ? (
        <Text tone="muted">{t("lastWorked", at(progress.workedAt))}</Text>
      ) : null}
    </>
  );
}

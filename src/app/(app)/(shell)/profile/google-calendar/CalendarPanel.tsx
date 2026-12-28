import { useTranslations } from "next-intl";

import { formatDate } from "@/lib/format";
import { localDayAndTime } from "@/lib/zoned-time";
import type { CalendarProgress, CalendarScreen } from "@/modules/google";
import { Button, Card, Text } from "@/ui";

import { DisconnectCalendar } from "./DisconnectCalendar";
import { SyncProgress } from "./SyncProgress";

/**
 * The person's Google account on the Google Calendar screen (spec 013,
 * AC-1.2, AC-1.3, AC-1.6, AC-5.1, AC-5.2, AC-6.1, AC-6.3): connected as whom, how it's
 * going and the way to stop; or "Not connected", how removing the calendar is
 * going or why it stopped, and the way to connect.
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
  const { connected, stopped, removal } = screen;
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
            <DisconnectCalendar />
          </>
        ) : (
          <>
            <Text>{t("notConnected")}</Text>
            {removal ? (
              <SyncProgress going={removal !== "gave_up"}>
                <Text>{t(`removal.${removal}`)}</Text>
              </SyncProgress>
            ) : null}
            {stopped ? (
              <Text>{t(stopped === "calendar_gone" ? "calendarGone" : "accessLost")}</Text>
            ) : null}
            {cancelled ? <Text tone="muted">{t("cancelled")}</Text> : null}
            {/* Out of the app: this address sends the person to Google. */}
            <Button href="/google/connect?for=calendar" external="same-tab">
              {t(stopped === "calendar_gone" ? "startAgain" : "connect")}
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

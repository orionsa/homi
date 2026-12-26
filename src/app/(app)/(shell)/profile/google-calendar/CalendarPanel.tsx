import { useTranslations } from "next-intl";

import { Button, Card, Text } from "@/ui";

/**
 * The person's Google account on the Google Calendar screen (spec 013,
 * AC-1.2, AC-1.3): connected as whom, or "Not connected" with the way to connect.
 */
export function CalendarPanel({
  email,
  cancelled,
}: {
  email: string | null;
  /** Back from Google without a connection. */
  cancelled: boolean;
}) {
  const t = useTranslations("googleCalendar");
  return (
    <Card as="section" labelledBy="calendar-account">
      <div className="flex flex-col items-start gap-3">
        <Text variant="subtitle" as="h2" id="calendar-account">
          {t("account")}
        </Text>
        {email ? (
          // A long address goes on to the next line, never past the card.
          <div className="max-w-full wrap-anywhere">
            <Text>{t("connectedAs", { email })}</Text>
          </div>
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

import { useTranslations } from "next-intl";

import { Button, Card, Text } from "@/ui";

import { DisconnectDrive } from "./DisconnectDrive";

/**
 * The person's Google account on the export screen (spec 011, AC-1.2,
 * AC-1.3, AC-6.5): connected as whom, with the way to disconnect, or "Not connected" with the way to connect.
 */
export function ExportPanel({
  email,
  accessLost,
  cancelled,
}: {
  email: string | null;
  accessLost: boolean;
  /** Back from Google without a connection. */
  cancelled: boolean;
}) {
  const t = useTranslations("export");
  return (
    <Card as="section" labelledBy="export-account">
      <div className="flex flex-col items-start gap-3">
        <Text variant="subtitle" as="h2" id="export-account">
          {t("account")}
        </Text>
        {email ? (
          <>
            <Text>{t("connectedAs", { email })}</Text>
            <DisconnectDrive />
          </>
        ) : (
          <>
            <Text>{t("notConnected")}</Text>
            {cancelled ? (
              <Text tone="muted">{t("cancelled")}</Text>
            ) : accessLost ? (
              <Text tone="muted">{t("accessLost")}</Text>
            ) : null}
            {/* Out of the app: this address sends the person to Google. */}
            <Button href="/google/connect" external="same-tab">
              {t("connect")}
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

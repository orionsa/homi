"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

import { Button, Card, Loader, Text } from "@/ui";

import { exportNowAction } from "./actions";

/** How often the screen looks whether the export is done (research R8). */
const CHECK_EVERY_MS = 3_000;

/**
 * "Export now" and what came of it (spec 011, AC-1.4, AC-1.6–1.8). While an
 * export is going, the screen draws itself again every 3 seconds, until it
 * ends or the screen closes. Homi finishes it either way.
 */
export function ExportNow({
  running,
  lastExport,
  latestUrl,
}: {
  running: boolean;
  lastExport: "ok" | "failed" | null;
  /** The newest spreadsheet, which a failed export after it leaves alone. */
  latestUrl: string | null;
}) {
  const t = useTranslations("export");
  const router = useRouter();
  const [starting, startTransition] = useTransition();

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => router.refresh(), CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [running, router]);

  const failed = !running && lastExport === "failed";
  return (
    <Card as="section" labelledBy="export-spreadsheet">
      <div className="flex flex-col items-start gap-3">
        <Text variant="subtitle" as="h2" id="export-spreadsheet">
          {t("spreadsheet")}
        </Text>
        {/* Read out when it changes, since nobody pressed anything then. */}
        <div role="status" className="flex flex-col items-start gap-3">
          {running ? (
            <Text>{t("working")}</Text>
          ) : failed ? (
            <Text tone="danger">{t("failed")}</Text>
          ) : latestUrl ? (
            <Text>{t("ready")}</Text>
          ) : null}
        </div>
        {running ? (
          <Loader label={t("workingLabel")} />
        ) : (
          <>
            {latestUrl ? (
              <Button
                href={latestUrl}
                external="new-tab"
                variant={failed ? "secondary" : "primary"}
              >
                {t(failed ? "openEarlier" : "open")}
              </Button>
            ) : null}
            {latestUrl && !failed ? <Text tone="muted">{t("again")}</Text> : null}
            <Button
              variant={latestUrl && !failed ? "secondary" : "primary"}
              loading={starting}
              onClick={() => startTransition(() => exportNowAction())}
            >
              {t(failed ? "tryAgain" : "exportNow")}
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

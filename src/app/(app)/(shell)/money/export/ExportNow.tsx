"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

import { Button, Card, Text } from "@/ui";

import { unlessOffline } from "../../shopping/live-refresh";
import { exportNowAction } from "./actions";

/** How often the screen looks whether the export is done (research R8). */
const CHECK_EVERY_MS = 3_000;

/**
 * "Export now" and what came of it (spec 011, AC-1.4, AC-1.6–1.8). While an
 * export is going, the screen draws itself again every 3 seconds, until it
 * ends or the screen closes. Homi finishes it either way.
 */
export function ExportNow({
  canExport,
  running,
  updating,
  kept,
  lastExport,
  latestUrl,
  missing,
}: {
  /** False when there's nothing to export now; an earlier spreadsheet still shows. */
  canExport: boolean;
  running: boolean;
  /** What's running is the nightly refresh. */
  updating: boolean;
  /** The newest spreadsheet is kept up to date, which moves to the next one (AC-3.9). */
  kept: boolean;
  lastExport: "ok" | "failed" | null;
  /** The newest spreadsheet, which a failed export after it leaves alone. */
  latestUrl: string | null;
  /** The spreadsheet that was kept up to date was deleted or trashed (AC-4.1). */
  missing: boolean;
}) {
  const t = useTranslations("export");
  const router = useRouter();
  const [starting, startTransition] = useTransition();

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(
      unlessOffline(() => router.refresh()),
      CHECK_EVERY_MS,
    );
    return () => clearInterval(timer);
  }, [running, router]);

  const failed = !running && lastExport === "failed";
  const ready = !running && !failed && latestUrl !== null;
  return (
    <Card as="section" labelledBy="export-spreadsheet">
      <div className="flex flex-col items-start gap-3">
        <Text variant="subtitle" as="h2" id="export-spreadsheet">
          {t("spreadsheet")}
        </Text>
        {/* Read out when it changes, since nobody pressed anything then. */}
        <div role="status" className="flex flex-col items-start gap-3">
          {running ? (
            <Text>{t(updating ? "updating" : "working")}</Text>
          ) : failed ? (
            <Text tone="danger">{t("failed")}</Text>
          ) : ready ? (
            <Text>{t("ready")}</Text>
          ) : missing ? (
            <Text>{t("missing")}</Text>
          ) : null}
        </div>
        {latestUrl ? (
          <Button href={latestUrl} external="new-tab" variant={ready ? "primary" : "secondary"}>
            {t(ready ? "open" : "openEarlier")}
          </Button>
        ) : null}
        {canExport && !running && (ready || kept) ? (
          <Text tone="muted">{t(kept ? "againKept" : "again")}</Text>
        ) : null}
        {canExport ? (
          <Button
            variant={ready ? "secondary" : "primary"}
            loading={starting || running}
            onClick={() => startTransition(() => exportNowAction())}
          >
            {t(failed ? "tryAgain" : "exportNow")}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";

import { Card, Checkbox, Text } from "@/ui";

import { keepUpToDateAction } from "./actions";

/**
 * "Keep it up to date" and how the last update went (spec 011, AC-3.1,
 * AC-3.5, AC-3.7), for the latest spreadsheet. A change is saved at once.
 */
export function KeepUpToDate({
  on,
  worked,
  updatedAt,
}: {
  on: boolean;
  /** False after a night that didn't work and will be tried again (AC-4.3). */
  worked: boolean;
  /** The last time it worked, on the house's clocks: "25/12/2026" and "03:45". */
  updatedAt: { date: string; time: string } | null;
}) {
  const t = useTranslations("export.keep");
  const [checked, setChecked] = useOptimistic(on);
  const [, startTransition] = useTransition();
  return (
    <Card as="section" labelledBy="export-keep">
      <div className="flex flex-col items-start gap-3">
        <Text variant="subtitle" as="h2" id="export-keep">
          {t("title")}
        </Text>
        <Checkbox
          label={t("label")}
          describedBy="export-keep-hint"
          checked={checked}
          onCheckedChange={(next) =>
            startTransition(async () => {
              setChecked(next);
              await keepUpToDateAction(next);
            })
          }
        />
        <Text tone="muted" id="export-keep-hint">
          {t(checked ? "on" : "off")}
        </Text>
        {on && !worked ? <Text tone="danger">{t("failed")}</Text> : null}
        {updatedAt ? <Text>{t(worked ? "worked" : "lastWorked", updatedAt)}</Text> : null}
      </div>
    </Card>
  );
}

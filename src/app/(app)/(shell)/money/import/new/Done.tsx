"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { formatMonth } from "@/lib/format";
import type { Month } from "@/lib/months";
import type { ImportResult } from "@/modules/finance";
import { Button, Card, Text } from "@/ui";

import { leaveImportAction } from "../actions";

/** After Import (spec 015, contracts/import.md "Done"): what was saved. */
export function Done({
  month,
  result,
  onAnother,
}: {
  month: Month;
  result: ImportResult;
  /** Starts again at the month, with the same spreadsheet (AC-6.3). */
  onAnother: () => void;
}) {
  const t = useTranslations("import");
  const locale = useLocale();
  const [finishing, setFinishing] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    top.current?.focus();
  }, []);

  return (
    <div ref={top} tabIndex={-1} className="outline-none">
      <Card as="section" labelledBy="import-done">
        <div className="flex flex-col items-start gap-3">
          <Text variant="subtitle" as="h2" id="import-done">
            {t("doneTitle", { month: formatMonth(month, locale) })}
          </Text>
          <Text>{t("doneText", { ...result })}</Text>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onAnother} disabled={finishing}>
              {t("anotherMonth")}
            </Button>
            <Button
              variant="secondary"
              loading={finishing}
              onClick={() => {
                setFinishing(true);
                void leaveImportAction(month).catch(() => setFinishing(false));
              }}
            >
              {t("finish")}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

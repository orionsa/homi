"use client";

import { useTranslations } from "next-intl";

import type { ImportRow } from "@/lib/sheet-import";

/** What the sheet says in a row, cell by cell (spec 015, AC-3.9). */
export function RowSays({ row }: { row: ImportRow }) {
  const t = useTranslations("import");
  return (
    <dl aria-label={t("sheetSays")} className="flex flex-wrap gap-x-4 gap-y-1 text-start">
      {row.says.map(({ title, text }, index) => (
        <div key={index} className="flex min-w-0 max-w-full gap-1 text-label">
          <dt className="shrink-0 text-muted-foreground">
            <bdi>{title || t("untitled")}</bdi>:
          </dt>
          <dd className="min-w-0 text-foreground [overflow-wrap:anywhere]">
            <bdi>{text}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}

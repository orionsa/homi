"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { formatMoney, formatMonth, isolate } from "@/lib/format";
import type { ImportRow, SheetTotal } from "@/lib/sheet-import";
import {
  Button,
  Card,
  Chip,
  ListSection,
  MoneyRow,
  RowList,
  SummaryTiles,
  Text,
  type MoneyRowStatus,
} from "@/ui";

import { decide } from "./import-review";
import { useCategoryName } from "./match-parts";
import type { ReviewProps } from "./ReviewStep";
import { RowEditor } from "./RowEditor";
import { RowSays } from "./RowSays";
import { StepNav } from "./StepNav";

/**
 * Step 5 (spec 015, AC-3.1, AC-3.2, AC-3.6, AC-3.8, AC-3.11): everything that
 * will be imported and everything that won't, with reasons. Nothing is saved
 * before Import. Pressing a row opens it, to correct it or leave it out.
 */
export function PreviewStep({
  onBack,
  onImport,
  sending,
  problem,
  ...props
}: ReviewProps & {
  onBack: () => void;
  onImport: () => void;
  sending: boolean;
  /** Why the last try saved nothing. */
  problem: string | undefined;
}) {
  const t = useTranslations("import");
  const money = useTranslations("money");
  const locale = useLocale();
  const { answers, onChange, month, house, matching, review } = props;
  const { expenses, incomes, leftOut, totals, sheetTotals, shortened } = review.preview;
  const nameOf = useCategoryName(house, matching);
  const [editing, setEditing] = useState<ImportRow | null>(null);
  const edit = (row: ImportRow) => (sending ? undefined : setEditing(row));

  function decideAbout(row: ImportRow, decision: Parameters<typeof decide>[2]) {
    onChange(decide(answers, [review.rows.get(row.key)!], decision));
    setEditing(null);
  }

  const rowOf = (row: ImportRow) => {
    const category = row.category ? nameOf(row.category) : "";
    const whose =
      row.memberId === null
        ? t("household")
        : (house.adults.find(({ id }) => id === row.memberId)?.name ?? "");
    const statuses: MoneyRowStatus[] = [
      ...(row.kind === "expense" && !row.isMust
        ? [{ label: t("niceToHave"), tone: "neutral" as const }]
        : []),
      ...(review.decisions.get(row.key)?.kind === "correct"
        ? [{ label: t("corrected"), tone: "info" as const }]
        : []),
    ];
    return (
      <li key={row.key}>
        <MoneyRow
          amount={row.amount ?? 0}
          label={row.description || category || whose}
          detail={
            row.kind === "income"
              ? whose
              : [t("dayNumber", { day: row.day ?? 0 }), isolate(category)].join(" · ")
          }
          statuses={statuses}
          onPress={() => edit(row)}
        />
      </li>
    );
  };

  const nothing = expenses.length + incomes.length === 0;
  return (
    <>
      <div className="flex flex-col gap-1">
        <Text variant="subtitle" as="h2">
          {t("previewTitle")}
        </Text>
        <Text tone="muted">{t("previewText")}</Text>
      </div>
      <SummaryTiles
        income={totals.incomes}
        expenses={totals.expenses}
        left={totals.left}
        labels={{
          income: money("income.title"),
          expenses: t("kinds.expenses"),
          left: t("leftOver"),
        }}
      />
      {shortened > 0 ? <Text>{t("shortened", { count: shortened })}</Text> : null}
      {sheetTotals.length > 0 ? <SheetTotals totals={sheetTotals} /> : null}

      {expenses.length > 0 ? (
        <ListSection
          id="import-expenses"
          title={t("expensesTitle", { count: expenses.length })}
          testId="import-expenses"
        >
          <RowList labelledBy="import-expenses">{expenses.map(rowOf)}</RowList>
        </ListSection>
      ) : null}
      {incomes.length > 0 ? (
        <ListSection
          id="import-incomes"
          title={t("incomesTitle", { count: incomes.length })}
          testId="import-incomes"
        >
          <RowList labelledBy="import-incomes">{incomes.map(rowOf)}</RowList>
        </ListSection>
      ) : null}
      {leftOut.length > 0 ? (
        <ListSection
          id="import-left-out"
          title={t("leftOutTitle", { count: leftOut.length })}
          testId="import-left-out"
        >
          <RowList labelledBy="import-left-out">
            {leftOut.map((row) => (
              <li key={row.key} className="flex flex-col items-start gap-1 px-1 py-2">
                <Text weight="medium">
                  {t("rowOf", { number: row.number, table: row.table + 1 })} ·{" "}
                  {t(`outReasons.${row.out ?? "left-out"}`)}
                </Text>
                <RowSays row={row} />
                {row.out === "left-out" || (row.out === "total" && row.kind === "expense") ? (
                  <Button variant="ghost" size="sm" onClick={() => edit(row)} disabled={sending}>
                    {t("importAfterAll", { number: row.number })}
                  </Button>
                ) : null}
              </li>
            ))}
          </RowList>
        </ListSection>
      ) : null}

      <StepNav
        problem={problem ?? (nothing ? t("nothingToImport") : undefined)}
        next={t("importNow", {
          expenses: expenses.length,
          incomes: incomes.length,
          month: formatMonth(month, locale),
        })}
        onNext={() => (nothing ? undefined : onImport())}
        onBack={onBack}
        loading={sending}
      />
      <RowEditor
        {...props}
        row={editing}
        onClose={() => setEditing(null)}
        onSave={(row, values) => decideAbout(row, { kind: "correct", values })}
        onLeave={editing?.out === null ? (row) => decideAbout(row, { kind: "leave" }) : undefined}
      />
    </>
  );
}

/** Each table's own total beside what was read from it (AC-3.8). A difference stops nothing. */
function SheetTotals({ totals }: { totals: readonly SheetTotal[] }) {
  const t = useTranslations("import");
  return (
    <Card as="section" labelledBy="import-totals">
      <div className="flex flex-col gap-3">
        <Text variant="subtitle" as="h3" id="import-totals">
          {t("totalsTitle")}
        </Text>
        <ul className="flex flex-col gap-3">
          {totals.map(({ table, sheet, rows, differs }) => (
            <li key={table} className="flex flex-col items-start gap-1">
              <Text>
                {t("tableTotal", {
                  table: table + 1,
                  sheet: isolate(formatMoney(sheet)),
                  rows: isolate(formatMoney(rows)),
                })}
              </Text>
              <Chip tone={differs ? "warning" : "success"}>
                {t(differs ? "totalsDiffer" : "totalsMatch")}
              </Chip>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { isolate } from "@/lib/format";
import { saysTotal, tableAt, TABLE_KINDS, type FoundTable } from "@/lib/sheet-import";
import { Button, Card, SegmentedControl, Select, Text } from "@/ui";

import {
  chooseColumn,
  chooseKind,
  columnLetter,
  correctShape,
  ROLES,
  tableProblem,
  tablesReady,
  type Answers,
} from "./import-answers";
import { StepNav } from "./StepNav";

/** How many example values a column shows, and how far down its titles can be. */
const EXAMPLES = 3;
const TITLE_ROWS = 15;

/**
 * Step 2 (spec 015, AC-1.3, AC-1.4): the tables Homi found, each with its
 * columns, for the adult to say what they are or to correct. A column is shown
 * with its title and a few of its values, one under the other on a phone.
 */
export function TablesStep({
  answers,
  onChange,
  onBack,
  onNext,
  loading,
  failed,
}: {
  answers: Answers;
  onChange: (answers: Answers) => void;
  onBack: () => void;
  onNext: () => void;
  /** Going on looks up what the same names were in an earlier import. */
  loading: boolean;
  failed: boolean;
}) {
  const t = useTranslations("import");
  const [asked, setAsked] = useState(false);
  const ready = tablesReady(answers);

  return (
    <>
      <div className="flex flex-col gap-1">
        <Text variant="subtitle" as="h2">
          {t("tablesTitle")}
        </Text>
        <Text tone="muted">{t("tablesText", { count: answers.tables.length })}</Text>
      </div>
      {answers.tables.map((_, index) => (
        <TableCard
          key={index}
          answers={answers}
          onChange={onChange}
          index={index}
          showErrors={asked}
        />
      ))}
      <StepNav
        problem={
          answers.tables.length === 0
            ? t("noTables")
            : asked && !ready
              ? t(
                  answers.tables.every((table) => table.kind === "skip")
                    ? "oneTableNeeded"
                    : "columnsNeeded",
                )
              : failed
                ? t("problems.offline")
                : undefined
        }
        loading={loading}
        onBack={onBack}
        onNext={() => {
          setAsked(true);
          if (ready) onNext();
        }}
      />
    </>
  );
}

function TableCard({
  answers,
  onChange,
  index,
  showErrors,
}: {
  answers: Answers;
  onChange: (answers: Answers) => void;
  index: number;
  showErrors: boolean;
}) {
  const t = useTranslations("import");
  const [correcting, setCorrecting] = useState(false);
  const draft = answers.tables[index]!;
  const table = tableAt(answers.tab!, draft);
  const problem = tableProblem(answers, index);
  const width = Math.max(...answers.tab!.rows.map((row) => row.length));
  const headingId = `import-table-${index}`;
  const correctId = `import-table-${index}-place`;

  /** "Amount (D)", or "Column D" for a column without a title. */
  const nameOf = (column: number) => {
    const letter = columnLetter(draft.firstColumn + column);
    const title = table.titles[column];
    return title ? t("columnTitled", { title: isolate(title), letter }) : t("column", { letter });
  };
  const columnOptions = [
    { value: "", label: t("noColumn") },
    ...table.titles.map((_, column) => ({ value: String(column), label: nameOf(column) })),
  ];

  return (
    <Card as="section" labelledBy={headingId}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Text variant="subtitle" as="h3" id={headingId}>
            {t("tableTitle", {
              number: index + 1,
              first: columnLetter(draft.firstColumn),
              last: columnLetter(draft.lastColumn),
            })}
          </Text>
          <Text tone="muted">{t("tableRows", { count: table.rows.length })}</Text>
          {draft.remembered ? <Text>{t("rememberedTable")}</Text> : null}
        </div>

        <ul
          aria-label={t("columns")}
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          data-testid="import-columns"
        >
          {table.titles.map((_, column) => (
            <li key={column} className="min-w-0 rounded-lg bg-muted p-3">
              <Text weight="medium">{nameOf(column)}</Text>
              <Text variant="caption" tone="muted">
                <bdi className="[overflow-wrap:anywhere]">{examplesOf(table, column)}</bdi>
              </Text>
            </li>
          ))}
        </ul>

        <SegmentedControl
          legend={t("whatIsIt")}
          options={TABLE_KINDS.map((kind) => ({ value: kind, label: t(`kinds.${kind}`) }))}
          value={draft.kind}
          onChange={(kind) => onChange(chooseKind(answers, index, kind))}
        />

        {draft.kind === "skip" ? null : (
          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            {ROLES[draft.kind].map((role) => (
              <Select
                key={role}
                label={t(`roles.${role}`)}
                value={String(draft.columns[role] ?? "")}
                error={
                  showErrors && problem?.missing.includes(role) ? t("columnNeeded") : undefined
                }
                options={columnOptions}
                onChange={({ target }) =>
                  onChange(
                    chooseColumn(
                      answers,
                      index,
                      role,
                      target.value === "" ? null : Number(target.value),
                    ),
                  )
                }
              />
            ))}
          </div>
        )}
        {problem?.overlaps != null ? (
          <Text tone="danger">{t("overlap", { number: problem.overlaps + 1 })}</Text>
        ) : null}

        <div className="flex flex-col items-start gap-3">
          <Button
            variant="ghost"
            onClick={() => setCorrecting(!correcting)}
            expanded={correcting}
            controls={correctId}
          >
            {t("correctTable")}
          </Button>
          <div id={correctId} hidden={!correcting} className="w-full">
            <div className="flex flex-col gap-3">
              <Text tone="muted">{t("correctTableText")}</Text>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Select
                  label={t("firstColumn")}
                  value={String(draft.firstColumn)}
                  options={letters(0, width)}
                  onChange={({ target }) =>
                    onChange(correctShape(answers, index, { firstColumn: Number(target.value) }))
                  }
                />
                <Select
                  label={t("lastColumn")}
                  value={String(draft.lastColumn)}
                  options={letters(draft.firstColumn, width)}
                  onChange={({ target }) =>
                    onChange(correctShape(answers, index, { lastColumn: Number(target.value) }))
                  }
                />
                <Select
                  label={t("titleRow")}
                  value={String(draft.titleRow ?? "")}
                  options={[
                    { value: "", label: t("noTitles") },
                    ...Array.from(
                      {
                        length: Math.min(
                          answers.tab!.rows.length,
                          Math.max(TITLE_ROWS, (draft.titleRow ?? 0) + 1),
                        ),
                      },
                      (_, row) => ({ value: String(row), label: String(row + 1) }),
                    ),
                  ]}
                  onChange={({ target }) =>
                    onChange(
                      correctShape(answers, index, {
                        titleRow: target.value === "" ? null : Number(target.value),
                      }),
                    )
                  }
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

const letters = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => ({
    value: String(from + index),
    label: columnLetter(from + index),
  }));

/** A column's first values, as the sheet shows them. */
function examplesOf(table: FoundTable, column: number): string {
  const values = table.rows
    .filter((row) => !row.aboveTitles && !row.cells.some(saysTotal))
    .flatMap((row) => row.cells[column]?.text ?? [])
    .slice(0, EXAMPLES)
    .map((text) => isolate(text.length > 40 ? `${text.slice(0, 39)}…` : text));
  return values.length > 0 ? values.join(" · ") : "–";
}

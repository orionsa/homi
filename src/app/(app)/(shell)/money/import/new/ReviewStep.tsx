"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { formatMoney, isolate } from "@/lib/format";
import type { Month } from "@/lib/months";
import {
  applyDecision,
  canImportAsItIs,
  type Decision,
  type ImportRow,
  type UnsureGroup,
} from "@/lib/sheet-import";
import { Button, Card, SegmentedControl, Text } from "@/ui";

import type { Answers } from "./import-answers";
import type { ImportHouse, Matching } from "./import-matches";
import { decide, importAll, leaveAll, type Review } from "./import-review";
import { useCategoryName } from "./match-parts";
import { RowEditor } from "./RowEditor";
import { RowSays } from "./RowSays";
import { StepNav } from "./StepNav";

/** How many rows of a group show at first, and how many more each time. */
const PAGE = 30;

export type ReviewProps = {
  answers: Answers;
  onChange: (answers: Answers) => void;
  month: Month;
  house: ImportHouse;
  matching: Matching;
  review: Review;
};

/**
 * Step 4 (spec 015, AC-3.7, AC-3.9, AC-3.10; research R14): every row Homi isn't
 * sure about, by reason, with what the sheet says. Each needs the adult's
 * decision, alone or with its whole group, before going on.
 */
export function ReviewStep({
  onBack,
  onNext,
  ...props
}: ReviewProps & { onBack: () => void; onNext: () => void }) {
  const t = useTranslations("import");
  const [asked, setAsked] = useState(false);
  const [editing, setEditing] = useState<ImportRow | null>(null);
  const { answers, onChange, month, review } = props;
  const left = review.preview.undecided.length;

  /** The editor starts from the last correction, if there is one. */
  function edit(row: ImportRow) {
    const decision = review.decisions.get(row.key);
    const decided = decision?.kind === "correct" ? applyDecision(row, decision, month) : null;
    setEditing(decided?.ok ? decided.row : row);
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <Text variant="subtitle" as="h2">
          {t("reviewTitle")}
        </Text>
        <Text tone="muted">{t("reviewText")}</Text>
        <div role="status">
          <Text>{t("rowsLeft", { count: left })}</Text>
        </div>
      </div>
      {review.groups.map((group) => (
        <Group key={group.reason} {...props} group={group} showErrors={asked} onEdit={edit} />
      ))}
      <StepNav
        problem={asked && left > 0 ? t("rowsLeft", { count: left }) : undefined}
        onBack={onBack}
        onNext={() => {
          setAsked(true);
          if (left === 0) onNext();
        }}
      />
      <RowEditor
        {...props}
        row={editing}
        onClose={() => setEditing(null)}
        onSave={(row, values) => {
          onChange(decide(answers, [review.rows.get(row.key)!], { kind: "correct", values }));
          setEditing(null);
        }}
      />
    </>
  );
}

function Group({
  answers,
  onChange,
  review,
  group,
  showErrors,
  onEdit,
  ...rest
}: ReviewProps & {
  group: UnsureGroup;
  showErrors: boolean;
  onEdit: (row: ImportRow) => void;
}) {
  const t = useTranslations("import");
  const [shown, setShown] = useState(PAGE);
  const { reason, rows, canImport } = group;
  const headingId = `import-review-${reason}`;
  return (
    <Card as="section" labelledBy={headingId}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Text variant="subtitle" as="h3" id={headingId}>
            {t(`reasons.${reason}.title`)}
          </Text>
          <Text tone="muted">{t(`reasons.${reason}.text`)}</Text>
        </div>
        {rows.length > 1 ? (
          <div className="flex flex-wrap gap-2">
            {canImport ? (
              <Button
                variant="secondary"
                onClick={() => onChange(importAll(answers, review, group))}
              >
                {t("importAll", { count: rows.length })}
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => onChange(leaveAll(answers, group))}>
              {t("leaveAll", { count: rows.length })}
            </Button>
          </div>
        ) : null}
        <ul className="flex flex-col gap-4">
          {rows.slice(0, shown).map((row) => (
            <UnsureRow
              key={row.key}
              {...rest}
              row={row}
              decision={review.decisions.get(row.key)}
              showErrors={showErrors}
              onDecide={(decision) => onChange(decide(answers, [row], decision))}
              onEdit={() => onEdit(row)}
            />
          ))}
        </ul>
        {rows.length > shown ? (
          <div className="flex">
            <Button variant="secondary" onClick={() => setShown(shown + PAGE)}>
              {t("showMore", { count: rows.length - shown })}
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function UnsureRow({
  row,
  decision,
  month,
  house,
  matching,
  showErrors,
  onDecide,
  onEdit,
}: Pick<ReviewProps, "month" | "house" | "matching"> & {
  row: ImportRow;
  decision: Decision | undefined;
  showErrors: boolean;
  onDecide: (decision: Decision) => void;
  onEdit: () => void;
}) {
  const t = useTranslations("import");
  const nameOf = useCategoryName(house, matching);
  const decided = decision?.kind === "correct" ? applyDecision(row, decision, month) : null;
  const corrected = decided?.ok ? decided.row : null;
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex flex-col gap-1">
        <Text weight="medium">{t("rowOf", { number: row.number, table: row.table + 1 })}</Text>
        <RowSays row={row} />
        {row.reasons.length > 1 ? (
          <Text>
            {t("alsoUnsure", {
              reasons: row.reasons
                .slice(1)
                .map((reason) => t(`reasons.${reason}.title`))
                .join(" · "),
            })}
          </Text>
        ) : null}
      </div>
      <SegmentedControl
        legend={t("whatToDo", { number: row.number })}
        options={[
          ...(canImportAsItIs(row) ? [{ value: "import" as const, label: t("asItIs") }] : []),
          { value: "correct" as const, label: t("correct") },
          { value: "leave" as const, label: t("leaveOut") },
        ]}
        value={decision?.kind ?? null}
        onChange={(kind) => (kind === "correct" ? onEdit() : onDecide({ kind }))}
      />
      {showErrors && decision === undefined ? <Text tone="danger">{t("chooseThis")}</Text> : null}
      {corrected ? (
        <div className="flex flex-wrap items-center gap-2">
          <Text>
            {t("correctedTo")}{" "}
            <bdi>
              {[
                formatMoney(corrected.amount ?? 0),
                ...(row.kind === "expense"
                  ? [
                      t("dayNumber", { day: corrected.day ?? 0 }),
                      isolate(corrected.category ? nameOf(corrected.category) : ""),
                    ]
                  : []),
                ...(corrected.description ? [isolate(corrected.description)] : []),
              ].join(" · ")}
            </bdi>
          </Text>
          <Button variant="ghost" onClick={onEdit}>
            {t("changeCorrection")}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

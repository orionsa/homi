"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import { formatMonth } from "@/lib/format";
import type { Day } from "@/lib/months";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";
import { Button, Card, Dialog, Steps, Text } from "@/ui";

import { leaveImportAction } from "../actions";
import {
  firstAnswers,
  monthChosen,
  STEPS,
  stepShown,
  type ImportFile,
  type Step,
} from "./import-answers";
import { matchingOf, type ImportHouse } from "./import-matches";
import { MatchStep } from "./MatchStep";
import { MonthAndTab } from "./MonthAndTab";
import { TablesStep } from "./TablesStep";

/**
 * The steps of an import (spec 015, contracts/import.md "The steps"; research
 * R4). Everything the adult answers is kept here, in the page, until Import:
 * going back loses nothing, and leaving leaves nothing behind (AC-3.5).
 *
 * The step is in the address (`?step=`), so the phone's own Back goes one step
 * back. After a reload the answers are gone, and the first step shows.
 */
export function ImportSteps({
  file,
  today,
  house,
}: {
  file: ImportFile;
  today: Day;
  house: ImportHouse;
}) {
  const t = useTranslations("import");
  const locale = useLocale();
  const [answers, setAnswers] = useState(() => firstAnswers(file.tabs, house.me));
  const [leaving, setLeaving] = useState(false);
  const [left, setLeft] = useState(false);
  const step = stepShown(answers, useSearchParams().get("step"));
  const month = monthChosen(answers);
  const matching = useMemo(
    () => (month === null ? null : matchingOf(answers, month, house)),
    [answers, month, house],
  );

  const isDirty = !left && (month !== null || answers.tab !== null);
  useUnsavedChanges(isDirty, `${t("leaveTitle")} ${t("leaveText")}`);

  // A new step starts at its top, and a screen reader goes on from there.
  const top = useRef<HTMLDivElement>(null);
  const shown = useRef<Step>(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    window.scrollTo(0, 0);
    top.current?.focus();
  }, [step]);

  const go = (to: Step) => window.history.pushState(null, "", `?step=${to}`);
  const back = () => go(STEPS[STEPS.indexOf(step) - 1]!);
  const common = { answers, onChange: setAnswers };

  async function leave() {
    setLeft(true);
    await leaveImportAction();
  }

  return (
    <div ref={top} tabIndex={-1} className="flex flex-col gap-6 outline-none">
      <Card as="section" labelledBy="import-file">
        <div className="flex flex-col gap-3">
          <Steps
            current={STEPS.indexOf(step) + 1}
            total={STEPS.length}
            label={t("step", {
              current: STEPS.indexOf(step) + 1,
              total: STEPS.length,
              name: t(`stepNames.${step}`),
            })}
          />
          <Text variant="subtitle" as="h2" id="import-file">
            {t("from")} <bdi>{file.name}</bdi>
          </Text>
          <Text tone="muted">
            {month === null ? t("noMonth") : t("intoMonth", { month: formatMonth(month, locale) })}
          </Text>
        </div>
      </Card>

      {step === "start" ? (
        <MonthAndTab {...common} file={file} today={today} onNext={() => go("tables")} />
      ) : null}
      {step === "tables" ? (
        <TablesStep {...common} onBack={back} onNext={() => go("match")} />
      ) : null}
      {step === "match" && matching ? (
        <MatchStep {...common} house={house} matching={matching} onBack={back} />
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setLeaving(true)}>
          {t("leave")}
        </Button>
        {step === "start" ? (
          <Button href="/google/connect?for=import" external="same-tab" variant="secondary">
            {t("chooseAnother")}
          </Button>
        ) : null}
      </div>
      <Dialog
        open={leaving}
        onOpenChange={setLeaving}
        title={t("leaveTitle")}
        description={t("leaveText")}
        confirmLabel={t("leaveConfirm")}
        cancelLabel={t("stay")}
        onConfirm={() => void leave()}
      />
    </div>
  );
}

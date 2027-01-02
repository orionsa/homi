"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { formatMonthName, isolate } from "@/lib/format";
import { importableMonths, type Day, type Month } from "@/lib/months";
import { Button, Card, Dialog, Select, Text } from "@/ui";

import { findRepeatsAction, loadAnswersAction, readTabAction, type ReadProblem } from "../actions";
import {
  chooseMonth,
  chooseTab,
  chooseYear,
  monthChosen,
  monthsIn,
  titlesIn,
  withTab,
  wouldLoseByMonth,
  wouldLoseByTab,
  type Answers,
  type ImportFile,
} from "./import-answers";
import { StepNav } from "./StepNav";

/** Only for these can choosing the file again help. */
const CHOOSE_AGAIN: readonly ReadProblem[] = ["ended", "gone", "otherFile"];

/**
 * Step 1 (spec 015, AC-1.2, AC-1.5): the month everything goes into, and the
 * tab to read. Homi suggests no month, whatever the tabs are called.
 */
export function MonthAndTab({
  answers,
  onChange,
  file,
  today,
  onNext,
}: {
  answers: Answers;
  onChange: (answers: Answers) => void;
  file: ImportFile;
  today: Day;
  onNext: () => void;
}) {
  const t = useTranslations("import");
  const locale = useLocale();
  const [asked, setAsked] = useState(false);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<ReadProblem | "offline" | null>(null);
  /** A change that would lose answers, waiting for a yes. */
  const [waiting, setWaiting] = useState<{ about: "tab" | "month"; next: Answers } | null>(null);
  const [imported, setImported] = useState<{ month: Month; on: string } | null>(null);

  const importable = importableMonths(today);
  const years = [...new Set(importable.map((month) => Number(month.slice(0, 4))))];
  const month = monthChosen(answers);

  /** The latest month asked about, so that a slow answer about another isn't shown. */
  const asking = useRef<Month | null>(null);
  async function change(next: Answers) {
    setWaiting(null);
    onChange(next);
    const chosen = monthChosen(next);
    if (chosen === month) return;
    asking.current = chosen;
    setImported(null);
    if (chosen === null) return;
    // Only a remark: without an answer the import goes on, and the review asks again.
    const found = await findRepeatsAction(chosen).catch(() => null);
    if (asking.current === chosen && found?.lastImportedOn) {
      setImported({ month: chosen, on: found.lastImportedOn });
    }
  }

  function changeMonth(next: Answers) {
    if (wouldLoseByMonth(answers)) setWaiting({ about: "month", next });
    else void change(next);
  }

  function changeTab(tabId: number | null) {
    setProblem(null);
    const next = chooseTab(answers, tabId);
    if (wouldLoseByTab(answers)) setWaiting({ about: "tab", next });
    else onChange(next);
  }

  async function next() {
    setAsked(true);
    setProblem(null);
    if (month === null || answers.tabId === null) return;
    if (answers.tab !== null) return onNext();
    setReading(true);
    const read = await readTabAction({ fileId: file.fileId, tabId: answers.tabId }).catch(
      () => null,
    );
    // Whether tables like these were imported before (AC-6.1).
    const titles = read?.ok ? titlesIn(read.tab) : [];
    const known =
      titles.length === 0
        ? { layouts: [] }
        : await loadAnswersAction({ titles, names: [] }).catch(() => null);
    setReading(false);
    if (read === null || known === null) return setProblem("offline");
    if (!read.ok) return setProblem(read.problem);
    onChange(withTab(answers, read.tab, known.layouts));
    onNext();
  }

  const missing = asked ? t("chooseThis") : undefined;
  return (
    <>
      <Card as="section" labelledBy="import-month">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Text variant="subtitle" as="h2" id="import-month">
              {t("monthTitle")}
            </Text>
            <Text tone="muted">{t("monthText")}</Text>
          </div>
          <div className="grid grid-cols-2 items-start gap-3">
            <Select
              label={t("month")}
              value={answers.monthNumber === null ? "" : String(answers.monthNumber)}
              error={answers.monthNumber === null ? missing : undefined}
              disabled={reading}
              options={[
                { value: "", label: t("choosePlease") },
                ...monthsIn(importable, answers.year).map((number) => ({
                  value: String(number),
                  label: formatMonthName(number, locale),
                })),
              ]}
              onChange={({ target }) =>
                changeMonth(chooseMonth(answers, target.value === "" ? null : Number(target.value)))
              }
            />
            <Select
              label={t("year")}
              value={answers.year === null ? "" : String(answers.year)}
              error={answers.year === null ? missing : undefined}
              disabled={reading}
              options={[
                { value: "", label: t("choosePlease") },
                ...years.map((year) => ({ value: String(year), label: String(year) })),
              ]}
              onChange={({ target }) =>
                changeMonth(
                  chooseYear(
                    answers,
                    target.value === "" ? null : Number(target.value),
                    importable,
                  ),
                )
              }
            />
          </div>
          <div role="status">
            {imported !== null && imported.month === month ? (
              <Text>{t("importedBefore", { date: imported.on })}</Text>
            ) : null}
          </div>
        </div>
      </Card>

      <Card as="section" labelledBy="import-tab">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Text variant="subtitle" as="h2" id="import-tab">
              {t("tabTitle")}
            </Text>
            <Text tone="muted">{t("tabText")}</Text>
          </div>
          <Select
            label={t("tab")}
            value={answers.tabId === null ? "" : String(answers.tabId)}
            error={answers.tabId === null ? missing : undefined}
            disabled={reading}
            options={[
              ...(file.tabs.length === 1 ? [] : [{ value: "", label: t("choosePlease") }]),
              ...file.tabs.map((tab) => ({
                value: String(tab.id),
                label: tab.hidden ? `${isolate(tab.title)} ${t("hiddenTab")}` : tab.title,
              })),
            ]}
            onChange={({ target }) => changeTab(target.value === "" ? null : Number(target.value))}
          />
        </div>
      </Card>

      <StepNav
        problem={
          problem !== null
            ? t(`problems.${problem}`)
            : asked && (month === null || answers.tabId === null)
              ? t("monthAndTabNeeded")
              : undefined
        }
        onNext={() => void next()}
        loading={reading}
      />
      {problem !== null && problem !== "offline" && CHOOSE_AGAIN.includes(problem) ? (
        <div className="flex">
          <Button href="/google/connect?for=import" external="same-tab">
            {t("chooseAgain")}
          </Button>
        </div>
      ) : null}
      <Dialog
        open={waiting !== null}
        onOpenChange={(open) => (open ? undefined : setWaiting(null))}
        title={t(waiting?.about === "month" ? "otherMonthTitle" : "otherTabTitle")}
        description={t(waiting?.about === "month" ? "otherMonthText" : "otherTabText")}
        confirmLabel={t("changeAnyway")}
        cancelLabel={t("cancel")}
        onConfirm={() => {
          if (waiting) void change(waiting.next);
        }}
      />
    </>
  );
}

"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import { formatMonth, isolate } from "@/lib/format";
import type { Day } from "@/lib/months";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";
import { Button, Card, Dialog, Steps, Text } from "@/ui";

import { findRepeatsAction, leaveImportAction, loadAnswersAction } from "../actions";
import { Done } from "./Done";
import {
  firstAnswers,
  monthChosen,
  STEPS,
  stepShown,
  withRemembered,
  type ImportFile,
  type Step,
} from "./import-answers";
import { importToSave } from "./import-to-save";
import { matchingOf, type ImportHouse } from "./import-matches";
import { reviewOf } from "./import-review";
import { MatchStep } from "./MatchStep";
import { MonthAndTab } from "./MonthAndTab";
import { ChooseInNewTab, NoAnswer } from "./NoAnswer";
import { PreviewStep } from "./PreviewStep";
import { ReviewStep } from "./ReviewStep";
import { TablesStep } from "./TablesStep";
import { useSaveImport } from "./use-save-import";

/** How many names can be asked about at once; a month has far fewer. */
const MAX_NAMES = 3_000;

/**
 * The steps of an import (spec 015, contracts/import.md "The steps"; research
 * R4). Everything the adult answers is kept here, in the page, until Import:
 * going back loses nothing, and leaving leaves nothing behind (AC-3.5).
 *
 * The step is in the address (`?step=`), so the phone's own Back goes one step
 * back. After a reload the answers are gone, and the first step shows.
 */
export function ImportSteps(props: StepsProps) {
  // Another month starts from nothing, with the same spreadsheet (AC-6.3):
  // no month, tab or decision is carried over (FR-006).
  const [round, setRound] = useState(0);
  return (
    <OneImport
      key={round}
      {...props}
      onAnother={() => {
        window.history.pushState(null, "", "?step=start");
        setRound(round + 1);
      }}
    />
  );
}

type StepsProps = { file: ImportFile; today: Day; house: ImportHouse };

function OneImport({
  file,
  today,
  house: atFirst,
  onAnother,
}: StepsProps & { onAnother: () => void }) {
  const t = useTranslations("import");
  const errors = useTranslations("financeErrors");
  const locale = useLocale();
  const [answers, setAnswers] = useState(() => firstAnswers(file.tabs, atFirst.me));
  const [leaving, setLeaving] = useState(false);
  const [left, setLeft] = useState(false);
  /** The house as it is now: categories can have changed since the page was opened. */
  const [houseNow, setHouseNow] = useState<ImportHouse | null>(null);
  const inHomi = houseNow ?? atFirst;
  const [remembering, setRemembering] = useState<"no" | "yes" | "failed">("no");
  const [lookingUp, setLookingUp] = useState<"no" | "yes" | "failed">("no");
  const [id, setId] = useState(() => crypto.randomUUID());
  const { saving, unanswered, send } = useSaveImport();
  /** Categories Import found deleted: their old names have to be matched again (AC-1.9). */
  const refusal = saving.phase === "open" ? saving.refusal : undefined;
  const [gone, setGone] = useState<readonly string[]>([]);
  const newlyGone = refusal?.categoryIds.filter((each) => !gone.includes(each)) ?? [];
  if (newlyGone.length > 0) setGone([...gone, ...newlyGone]);
  // That one was saved and undone: importing again is another import.
  const [undone, setUndone] = useState<typeof refusal>();
  if (refusal?.error === "import-undone" && refusal !== undone) {
    setUndone(refusal);
    setId(crypto.randomUUID());
  }
  const house = useMemo(
    () => ({ ...inHomi, categories: inHomi.categories.filter((each) => !gone.includes(each.id)) }),
    [inHomi, gone],
  );

  const month = monthChosen(answers);
  const matching = useMemo(
    () => (month === null ? null : matchingOf(answers, month, house)),
    [answers, month, house],
  );
  const review = useMemo(
    () => (month === null || matching === null ? null : reviewOf(answers, month, house, matching)),
    [answers, month, house, matching],
  );
  const asked = useSearchParams().get("step");
  const step = stepShown(answers, asked, {
    namesLeft: matching?.left,
    toReview: review?.groups.length,
    undecided: review?.preview.undecided.length,
  });

  const isDirty = !left && saving.phase !== "done" && (month !== null || answers.tab !== null);
  // Once it was sent it may be saved, whatever happens here.
  const leaveText = t(unanswered || saving.phase === "sending" ? "leaveUnknownText" : "leaveText");
  useUnsavedChanges(isDirty, `${t("leaveTitle")} ${leaveText}`);

  // A new step starts at its top, and a screen reader goes on from there.
  const top = useRef<HTMLDivElement>(null);
  const shown = useRef<Step>(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    window.scrollTo(0, 0);
    top.current?.focus();
  }, [step]);

  // When an answer is missing again the address still asks for a later step:
  // giving that answer mustn't jump ahead by itself.
  useEffect(() => {
    if (asked !== null && asked !== step) window.history.replaceState(null, "", `?step=${step}`);
  }, [asked, step]);

  const go = (to: Step) => window.history.pushState(null, "", `?step=${to}`);
  const back = () => {
    const before = STEPS[STEPS.indexOf(step) - 1]!;
    go(before === "review" && review?.groups.length === 0 ? "match" : before);
  };
  const common = { answers, onChange: setAnswers };

  /** Looks up what these tables' names were in an earlier import, and goes on to them. */
  async function toMatch() {
    if (matching === null) return;
    setRemembering("yes");
    const names = [
      ...matching.categories.map(({ key }) => ({ kind: "category" as const, oldName: key })),
      ...matching.must.map(({ key }) => ({ kind: "must" as const, oldName: key })),
      ...matching.incomes.map(({ key }) => ({ kind: "income" as const, oldName: key })),
    ].slice(0, MAX_NAMES);
    const known = await loadAnswersAction({ names }).catch(() => null);
    setRemembering(known ? "no" : "failed");
    if (!known) return;
    setHouseNow(known.house);
    setAnswers((now) => withRemembered(now, known.matches));
    go("match");
  }

  /** Looks up what's already in Homi, each time anew, and goes on to the rows that need a decision. */
  async function toReview() {
    if (month === null) return;
    setLookingUp("yes");
    const found = await findRepeatsAction(month).catch(() => null);
    setLookingUp(found ? "no" : "failed");
    if (!found) return;
    setAnswers((now) => ({ ...now, repeats: { ...found.repeats, month } }));
    go("review");
  }

  async function leave() {
    setLeft(true);
    await leaveImportAction().catch(() => setLeft(false));
  }

  const refused = refusal
    ? errors(refusal.error, {
        remaining: "",
        names: inHomi.categories
          .filter((each) => refusal.categoryIds.includes(each.id))
          .map((each) => isolate(each.name))
          .join(", "),
      })
    : undefined;

  if (saving.phase === "done") {
    return <Done month={saving.month} result={saving.result} onAnother={onAnother} />;
  }
  const sending = saving.phase === "sending";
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

      {unanswered ? (
        <NoAnswer
          problem={unanswered.problem}
          sending={sending}
          onRetry={() => void send(unanswered.sent)}
        />
      ) : (
        <>
          {step === "start" ? (
            <MonthAndTab {...common} file={file} today={today} onNext={() => go("tables")} />
          ) : null}
          {step === "tables" ? (
            <TablesStep
              {...common}
              onBack={back}
              onNext={() => void toMatch()}
              loading={remembering === "yes"}
              failed={remembering === "failed"}
            />
          ) : null}
          {step === "match" && matching ? (
            <MatchStep
              {...common}
              house={house}
              matching={matching}
              onBack={back}
              onNext={() => void toReview()}
              loading={lookingUp === "yes"}
              failed={lookingUp === "failed"}
              notice={refused}
            />
          ) : null}
          {step === "review" && month !== null && matching && review ? (
            <ReviewStep
              {...common}
              month={month}
              house={house}
              matching={matching}
              review={review}
              onBack={back}
              onNext={() => go("preview")}
            />
          ) : null}
          {step === "preview" && month !== null && matching && review ? (
            <>
              <PreviewStep
                {...common}
                month={month}
                house={house}
                matching={matching}
                review={review}
                onBack={back}
                onImport={() =>
                  void send(importToSave({ id, file, month, answers, matching, review }))
                }
                sending={sending}
                problem={
                  saving.phase === "open" && saving.problem
                    ? t(`problems.${saving.problem}`)
                    : refused
                }
              />
              {saving.phase === "open" && saving.problem ? <ChooseInNewTab /> : null}
            </>
          ) : null}
        </>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setLeaving(true)}>
          {t("leave")}
        </Button>
        {step === "start" && !unanswered ? (
          <Button href="/google/connect?for=import" external="same-tab" variant="secondary">
            {t("chooseAnother")}
          </Button>
        ) : null}
      </div>
      <Dialog
        open={leaving}
        onOpenChange={setLeaving}
        title={t("leaveTitle")}
        description={leaveText}
        confirmLabel={t("leaveConfirm")}
        cancelLabel={t("stay")}
        onConfirm={() => void leave()}
      />
    </div>
  );
}

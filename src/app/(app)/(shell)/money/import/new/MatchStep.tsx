"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { isolate } from "@/lib/format";
import { Card, SegmentedControl, Select, Text } from "@/ui";

import { CategoryMatches } from "./CategoryMatch";
import { matchMust } from "./import-matches";
import { IncomeMatches } from "./IncomeMatch";
import type { MatchProps } from "./match-parts";
import { StepNav } from "./StepNav";

/**
 * Step 3 (spec 015, AC-1.8, AC-1.11, AC-2.1 to AC-2.4, AC-4.1, AC-4.2): what
 * each old name is in Homi. Each name is answered once, however many rows it has.
 */
export function MatchStep({
  onBack,
  onNext,
  loading,
  failed,
  notice,
  ...props
}: Omit<MatchProps, "showErrors"> & {
  onBack: () => void;
  onNext: () => void;
  /** Going on looks up what's already in Homi in that month. */
  loading: boolean;
  failed: boolean;
  /** Why it came back here after Import, for example a category that was deleted meanwhile. */
  notice: string | undefined;
}) {
  const t = useTranslations("import");
  const [asked, setAsked] = useState(false);
  const { answers, onChange, house, matching } = props;
  const { categories, must, incomes, left } = matching;
  const shared = { ...props, showErrors: asked };

  return (
    <>
      <div className="flex flex-col gap-1">
        <Text variant="subtitle" as="h2">
          {t("matchTitle")}
        </Text>
        <div role="status">
          <Text tone="muted">{t("namesLeft", { count: left })}</Text>
        </div>
        {notice ? (
          <div role="alert">
            <Text tone="danger">{notice}</Text>
          </div>
        ) : null}
      </div>

      {categories.length > 0 ? <CategoryMatches {...shared} /> : null}

      {must.length > 0 ? (
        <Card as="section" labelledBy="import-must">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <Text variant="subtitle" as="h3" id="import-must">
                {t("mustTitle")}
              </Text>
              <Text tone="muted">{t("mustText")}</Text>
            </div>
            {must.map(({ key, value, rows, isMust, remembered }) => (
              <div key={key} className="flex flex-col gap-1">
                <SegmentedControl
                  legend={t("mustValue", { value: isolate(value), count: rows })}
                  options={[
                    { value: "must", label: t("must") },
                    { value: "nice", label: t("niceToHave") },
                  ]}
                  value={isMust === null ? null : isMust ? "must" : "nice"}
                  onChange={(chosen) => onChange(matchMust(answers, key, chosen === "must"))}
                />
                {remembered ? (
                  <Text variant="caption" tone="muted">
                    {t("rememberedValue")}
                  </Text>
                ) : null}
                {asked && isMust === null ? <Text tone="danger">{t("chooseThis")}</Text> : null}
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {incomes.length > 0 ? <IncomeMatches {...shared} /> : null}

      {categories.length > 0 ? (
        <Card as="section" labelledBy="import-payer">
          <div className="flex flex-col gap-4">
            <Text variant="subtitle" as="h3" id="import-payer">
              {t("payerTitle")}
            </Text>
            <Select
              label={t("payer")}
              hint={t("payerText")}
              value={answers.payerId}
              options={house.adults.map(({ id, name }) => ({ value: id, label: name }))}
              onChange={({ target }) => onChange({ ...answers, payerId: target.value })}
            />
          </div>
        </Card>
      ) : null}

      <StepNav
        problem={
          asked && left > 0
            ? t("namesLeft", { count: left })
            : failed
              ? t("problems.offline")
              : undefined
        }
        loading={loading}
        onBack={onBack}
        onNext={() => {
          setAsked(true);
          if (left === 0) onNext();
        }}
      />
    </>
  );
}

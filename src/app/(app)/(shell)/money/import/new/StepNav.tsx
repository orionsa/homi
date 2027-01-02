"use client";

import { useTranslations } from "next-intl";

import { Button, Text } from "@/ui";

/** The end of each step: what still stops the adult, then Back and the way on. */
export function StepNav({
  problem,
  next,
  onNext,
  onBack,
  loading = false,
}: {
  /** Why it can't go on, announced when it appears. */
  problem?: string | undefined;
  /** The main button's text, when it isn't "Continue". */
  next?: string;
  onNext: () => void;
  onBack?: (() => void) | undefined;
  loading?: boolean;
}) {
  const t = useTranslations("import");
  return (
    <div className="flex flex-col gap-3">
      <div role="alert">{problem ? <Text tone="danger">{problem}</Text> : null}</div>
      <div className="flex flex-wrap gap-2">
        {onBack ? (
          <Button variant="secondary" onClick={onBack} disabled={loading}>
            {t("back")}
          </Button>
        ) : null}
        <Button onClick={onNext} loading={loading} wrap>
          {next ?? t("next")}
        </Button>
      </div>
    </div>
  );
}

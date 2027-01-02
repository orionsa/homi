"use client";

import { useTranslations } from "next-intl";

import { Button, Card, Text } from "@/ui";

import type { SaveProblem } from "./use-save-import";

/**
 * Import was tapped and no answer came (spec 015, AC-1.9): it may have been
 * saved, so nothing can be changed now. Trying again can't import it twice.
 */
export function NoAnswer({
  problem,
  sending,
  onRetry,
}: {
  problem: SaveProblem;
  sending: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations("import");
  return (
    <Card as="section" labelledBy="import-no-answer">
      <div className="flex flex-col items-start gap-3">
        <Text variant="subtitle" as="h2" id="import-no-answer">
          {t("noAnswerTitle")}
        </Text>
        <div role="alert">
          <Text>{t("noAnswerText")}</Text>
        </div>
        {problem === "offline" ? null : <ChooseInNewTab />}
        <Button onClick={onRetry} loading={sending}>
          {t("tryAgain")}
        </Button>
      </div>
    </Card>
  );
}

/** The access ended with everything answered: choosing the file in another window keeps the answers here. */
export function ChooseInNewTab() {
  const t = useTranslations("import");
  return (
    <div className="flex flex-col items-start gap-2">
      <Text>{t("chooseInNewTab")}</Text>
      <Button href="/google/connect?for=import" external="new-tab" variant="secondary">
        {t("chooseAgain")}
      </Button>
    </div>
  );
}

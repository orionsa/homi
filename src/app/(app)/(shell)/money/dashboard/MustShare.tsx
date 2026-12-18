import { getTranslations } from "next-intl/server";

import type { MonthSummary } from "@/modules/finance";
import { Card, ShareBar, Text } from "@/ui";

import type { ChartLabels } from "./chart-labels";

/** Part 3 (AC-3.4): must and nice-to-have, adding up to the month's expenses. */
export async function MustShare({
  summary,
  labels,
}: {
  summary: MonthSummary;
  labels: ChartLabels;
}) {
  const t = await getTranslations("money");
  return (
    <Card as="section" labelledBy="must-or-nice">
      <div className="flex flex-col gap-2">
        <Text variant="subtitle" as="h2" id="must-or-nice">
          {t("mustOrNice")}
        </Text>
        <ShareBar
          label={t("mustOrNice")}
          parts={[
            { label: t("status.must"), amount: summary.must },
            { label: t("status.niceToHave"), amount: summary.niceToHave },
          ]}
          labels={labels.share}
        />
      </div>
    </Card>
  );
}

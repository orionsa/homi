import { getTranslations } from "next-intl/server";

import type { Dashboard } from "@/modules/finance";
import { Card, Text, TrendChart } from "@/ui";

import { monthViewHref, type MonthView } from "../month-view";
import { chartLabels, monthLabels } from "./chart-labels";

/**
 * Part 5 (AC-3.5, AC-3.6): income and expenses for the 12 months ending at
 * the picked month, the expenses' estimated part hatched, what's left as a
 * marker. Months before the house's first data are gaps, not ₪0. Each
 * column opens the dashboard on its month.
 */
export async function Trend({
  trend,
  locale,
  view,
}: {
  trend: Dashboard["trend"];
  locale: string;
  /** The month's address as shown: a column keeps its filter and comparison. */
  view: MonthView;
}) {
  const t = await getTranslations("money");
  const labels = await chartLabels();
  return (
    <Card as="section" labelledBy="trend">
      <div className="flex flex-col gap-2">
        <Text variant="subtitle" as="h2" id="trend">
          {t("dashboard.trend")}
        </Text>
        <TrendChart
          {...labels.trend}
          label={t("dashboard.trend")}
          months={trend.map((month) => ({
            key: month.month,
            ...monthLabels(month.month, locale),
            href: monthViewHref(view, { month: month.month }),
            totals: month.totals,
          }))}
          labels={{
            income: t("summary.income"),
            expenses: t("summary.expenses"),
            estimate: labels.estimate,
            left: t("summary.left"),
          }}
        />
      </div>
    </Card>
  );
}

import { getTranslations } from "next-intl/server";

import { formatMonth, formatMoney } from "@/lib/format";
import type { Compare, Dashboard } from "@/modules/finance";
import { Card, ComparisonBars, SectionTabs, Text } from "@/ui";

import { monthViewHref, type MonthView } from "../month-view";
import { chartLabels, type CategoryInfo } from "./chart-labels";

/**
 * Part 7, "Compared with" (spec 009, AC-9.1–9.6; research R13): the month's
 * expenses and each category against the previous month, or with
 * `&compare=year` the same month last year, as bars up or down from zero
 * with the change in shekels and percent. The switch between the two is a
 * pair of links (the section bar's look), so it works without JavaScript. A note names the month
 * that includes estimates; a month before the house's data has "nothing to
 * compare with".
 */
export async function Comparison({
  dashboard,
  categoryOf,
  locale,
  view,
}: {
  dashboard: Dashboard;
  view: MonthView;
  categoryOf: (id: string) => CategoryInfo;
  locale: string;
}) {
  const t = await getTranslations("money.dashboard.comparison");
  const labels = await chartLabels();
  const { comparison, compare, month } = dashboard;
  const options: { value: Compare; label: string }[] = [
    { value: "month", label: t("lastMonth") },
    { value: "year", label: t("lastYear") },
  ];
  const title = comparison
    ? t("title", { month: formatMonth(comparison.other, locale) })
    : t("titleEmpty");
  return (
    <Card as="section" labelledBy="comparison">
      <div className="flex flex-col gap-3">
        <Text variant="subtitle" as="h2" id="comparison">
          {title}
        </Text>
        <SectionTabs
          label={t("switchLabel")}
          items={options.map((option) => ({
            label: option.label,
            href: monthViewHref(view, { compare: option.value }, "comparison"),
            current: option.value === compare,
          }))}
        />
        {comparison === null ? (
          <Text tone="muted">{t("nothing")}</Text>
        ) : (
          <>
            <Text weight="medium" id="comparison-expenses">
              {t("expenses", {
                picked: formatMoney(comparison.expenses.picked),
                other: formatMoney(comparison.expenses.other),
                change: signed(comparison.expenses.change),
              })}
            </Text>
            {comparison.estimatesIn.length > 0 ? (
              <Text tone="muted" id="comparison-estimates">
                {t("estimatesIn", {
                  months: comparison.estimatesIn
                    .map((which) =>
                      formatMonth(which === "picked" ? month : comparison.other, locale),
                    )
                    .join(", "),
                })}
              </Text>
            ) : null}
            {comparison.categories.length > 0 ? (
              <ComparisonBars
                label={title}
                rows={comparison.categories.map((row) => ({
                  key: row.categoryId,
                  label: categoryOf(row.categoryId).name,
                  change: row.change,
                  percent: row.percent,
                }))}
                labels={labels.comparison}
              />
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}

/** "+₪240.00", "-₪180.00", "₪0.00". */
function signed(agorot: number): string {
  return agorot > 0 ? `+${formatMoney(agorot)}` : formatMoney(agorot);
}

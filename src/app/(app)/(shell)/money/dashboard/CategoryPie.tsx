import { getTranslations } from "next-intl/server";

import type { MonthSummary } from "@/modules/finance";
import { Card, PieChart, Text } from "@/ui";

import type { CategoryInfo, ChartLabels } from "./chart-labels";

/**
 * Part 2 (AC-3.3, AC-3.6): spending by category as a pie, each slice in the
 * category's colour with its estimated part hatched. Each row opens the
 * month's list filtered to the category (spec 003, AC-2.4). Its id stays
 * `by-category`, as spec 003's "By category".
 */
export async function CategoryPie({
  summary,
  categoryOf,
  categoryHref,
  labels,
}: {
  summary: MonthSummary;
  categoryOf: (id: string) => CategoryInfo;
  categoryHref: (id: string) => string;
  labels: ChartLabels;
}) {
  const t = await getTranslations("money");
  if (summary.categories.length === 0) return null;
  return (
    <Card as="section" labelledBy="by-category">
      <div className="flex flex-col gap-2">
        <Text variant="subtitle" as="h2" id="by-category">
          {t("byCategory")}
        </Text>
        <PieChart
          label={t("dashboard.pieLabel")}
          slices={summary.categories.map((total) => {
            const category = categoryOf(total.categoryId);
            return {
              key: total.categoryId,
              label: category.name,
              amount: total.total,
              estimate: total.notYetReal,
              color: category.color,
              href: categoryHref(total.categoryId),
            };
          })}
          labels={labels.pie}
        />
      </div>
    </Card>
  );
}

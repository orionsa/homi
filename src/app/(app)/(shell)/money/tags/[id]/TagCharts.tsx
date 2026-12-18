import { getLocale, getTranslations } from "next-intl/server";

import { addMonths, type Month } from "@/lib/months";
import type { TagSummary } from "@/modules/finance";
import { Card, PieChart, ShareBar, Text, TrendChart } from "@/ui";

import { chartLabels, monthLabels, type CategoryInfo } from "../../dashboard/chart-labels";

/**
 * A tag's figures as charts (spec 009, User Story 11; research R15), above
 * spec 003's lists, while `dashboard` is released:
 *
 * - **by category** as a pie, each row showing only that category's
 *   expenses of the tag (`?category=` on this page);
 * - **by month** as single-series columns from the tag's first month to
 *   its last, a month in between with nothing as an empty (₪0) column;
 * - **must vs. nice-to-have** as the dashboard's split bar.
 *
 * The amounts are spec 003's `getTagSummary`, unchanged, so they always
 * equal the lists (AC-11.2). A tag never has expected or estimated amounts,
 * so nothing is hatched. A tag without expenses has no charts (AC-11.3).
 */
export async function TagCharts({
  tag,
  categoryOf,
}: {
  tag: TagSummary;
  categoryOf: (id: string) => CategoryInfo;
}) {
  if (tag.expenses.length === 0) return null;
  const t = await getTranslations("money");
  const locale = await getLocale();
  const labels = await chartLabels();
  const months = monthsFromTo(tag.byMonth);
  const byMonth = new Map(tag.byMonth.map((each) => [each.month, each.total]));
  return (
    <Card as="section" labelledBy="tag-charts">
      <div className="flex flex-col gap-4">
        <Text variant="subtitle" as="h2" id="tag-charts">
          {t("tagsPage.charts")}
        </Text>
        <PieChart
          label={t("tagsPage.byCategory")}
          slices={tag.byCategory.map((each) => {
            const category = categoryOf(each.categoryId);
            return {
              key: each.categoryId,
              label: category.name,
              amount: each.total,
              color: category.color,
              href: `/money/tags/${tag.id}?category=${each.categoryId}#tag-expenses`,
            };
          })}
          labels={labels.pie}
        />
        <TrendChart
          {...labels.trend}
          mode="single"
          label={t("tagsPage.byMonth")}
          months={months.map((month) => ({
            key: month,
            ...monthLabels(month, locale),
            value: { amount: byMonth.get(month) ?? 0 },
          }))}
          labels={{ value: t("tagsPage.total"), estimate: labels.estimate }}
        />
        <ShareBar
          label={t("mustOrNice")}
          parts={[
            { label: t("status.must"), amount: tag.must },
            { label: t("status.niceToHave"), amount: tag.niceToHave },
          ]}
          labels={labels.share}
        />
      </div>
    </Card>
  );
}

/** Every month from the tag's first to its last, in order. */
function monthsFromTo(byMonth: readonly { month: Month }[]): Month[] {
  const sorted = byMonth.map((each) => each.month).sort();
  const first = sorted[0];
  const last = sorted.at(-1);
  if (!first || !last) return [];
  const months: Month[] = [];
  for (let month = first; month <= last; month = addMonths(month, 1)) months.push(month);
  return months;
}

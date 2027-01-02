import { getTranslations } from "next-intl/server";

import { Card, PieChart, SectionTitle, Text } from "@/ui";

import type { CategoryInfo, ChartLabels } from "./chart-labels";

/**
 * Part 2 (AC-3.3, AC-3.6): spending by category as a pie, each slice in the
 * category's colour with its estimated part hatched. Each row opens the
 * month's list filtered to the category (spec 003, AC-2.4). Its id stays
 * `by-category`, as spec 003's "By category". The recurring bills screen has
 * the same card with its own numbers, explained by a `note`.
 */
export async function CategoryPie({
  categories,
  label,
  note,
  categoryOf,
  categoryHref,
  labels,
}: {
  /** Largest first; `notYetReal` is the part that's expected or estimated. */
  categories: readonly { categoryId: string; total: number; notYetReal: number }[];
  /** What the pie shows, for screen readers; "Expenses by category" without it. */
  label?: string;
  /** A line under the heading saying what the amounts are. */
  note?: string;
  categoryOf: (id: string) => CategoryInfo;
  categoryHref: (id: string) => string;
  labels: ChartLabels;
}) {
  const t = await getTranslations("money");
  if (categories.length === 0) return null;
  return (
    <Card as="section" labelledBy="by-category">
      <div className="flex flex-col gap-2">
        <SectionTitle id="by-category">{t("byCategory")}</SectionTitle>
        {note ? <Text tone="muted">{note}</Text> : null}
        <PieChart
          label={label ?? t("dashboard.pieLabel")}
          slices={categories.map((total) => {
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

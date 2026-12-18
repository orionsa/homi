import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { formatMoney } from "@/lib/format";
import type { BudgetProgress } from "@/modules/finance";
import { Button, Card, ProgressBar, Text } from "@/ui";

import type { CategoryInfo, ChartLabels } from "./chart-labels";

/**
 * Part 4 (AC-4.1–4.6): a bar per category with a budget that month, largest
 * percentage first (finance's order): spent of budget, the percentage, and
 * what's left or, from the bar, how much it's over. The tone is said in
 * words too ("Close to budget", "Over budget"), never by colour alone. Then
 * the month's total against the sum of the budgets. Without budgets: "No
 * budgets set", linking to Budgets. A category's name opens its page over
 * time on the picked month (T015, AC-10.4).
 */
export async function BudgetBars({
  budgets,
  month,
  categoryOf,
  labels,
}: {
  budgets: BudgetProgress;
  /** The picked month: a bar opens its category's page on it (AC-10.4). */
  month: string;
  categoryOf: (id: string) => CategoryInfo;
  labels: ChartLabels;
}) {
  const t = await getTranslations("money.dashboard");
  return (
    <Card as="section" labelledBy="budgets">
      <div className="flex flex-col gap-3">
        <Text variant="subtitle" as="h2" id="budgets">
          {t("budgets")}
        </Text>
        {budgets.total === null ? (
          <div className="flex flex-col items-start gap-2">
            <Text tone="muted">{t("noBudgets")}</Text>
            <Button href="/money/settings/budgets" size="sm" variant="secondary">
              {t("setBudgets")}
            </Button>
          </div>
        ) : (
          <>
            <ul className="flex flex-col gap-4">
              {budgets.rows.map((row) => {
                const name = categoryOf(row.categoryId).name;
                return (
                  <li
                    key={row.categoryId}
                    data-budget={row.categoryId}
                    data-tone={row.tone}
                    className="flex flex-col gap-1"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <Link
                        href={`/money/categories/${row.categoryId}?month=${month}`}
                        className="min-h-11 content-center font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        {name}
                      </Link>
                      <Text tone="muted">
                        {t("spentOf", {
                          spent: formatMoney(row.spent),
                          budget: formatMoney(row.budget),
                          percent: row.percent,
                        })}
                      </Text>
                    </div>
                    <ProgressBar
                      label={name}
                      value={row.spent}
                      max={row.budget}
                      estimate={row.notYetReal}
                      tone={row.tone}
                      labels={labels.progress}
                    />
                    {row.tone === "over" ? null : (
                      <Text tone="muted">
                        {row.tone === "warning" ? `${t("closeToBudget")} · ` : ""}
                        {t("left", { amount: formatMoney(row.budget - row.spent) })}
                      </Text>
                    )}
                  </li>
                );
              })}
            </ul>
            <Text weight="medium" id="budgets-total">
              {t("total", {
                spent: formatMoney(budgets.total.spent),
                budget: formatMoney(budgets.total.budget),
              })}
            </Text>
          </>
        )}
      </div>
    </Card>
  );
}

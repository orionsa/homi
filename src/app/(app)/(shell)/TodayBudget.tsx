import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { formatMoney } from "@/lib/format";
import type { BudgetProgress } from "@/modules/finance";

import { TodaySection } from "./TodaySection";

/**
 * Spending against budget on Today (spec 009, AC-7.1–7.3; research R10):
 * "This month: ₪… of ₪… budgeted (…%)", then each category at 80% or more of
 * its budget with its tone in words, every line opening Money. It uses
 * finance's `getBudgetProgress`, the dashboard's own figures, so the two
 * always agree. The page leaves it out without budgets this month.
 */
export async function TodayBudget({
  budgets,
  nameOf,
}: {
  budgets: BudgetProgress;
  /** A category's name in the person's language. */
  nameOf: (categoryId: string) => string;
}) {
  const t = await getTranslations("today.budget");
  if (budgets.total === null) return null;
  const { spent, budget } = budgets.total;
  const lines = [
    {
      key: "total",
      text: t("total", {
        spent: formatMoney(spent),
        budget: formatMoney(budget),
        percent: Math.floor((spent * 100) / budget),
      }),
    },
    ...budgets.rows
      .filter((row) => row.tone !== "normal")
      .map((row) => ({
        key: row.categoryId,
        text: t(row.tone === "over" ? "over" : "warning", {
          name: nameOf(row.categoryId),
          spent: formatMoney(row.spent),
          budget: formatMoney(row.budget),
          percent: row.percent,
        }),
      })),
  ];
  return (
    <TodaySection id="today-budget" title={t("title")}>
      {lines.map((line) => (
        <li key={line.key} data-line={line.key}>
          <Link
            href="/money"
            className="flex min-h-11 items-center rounded-lg border border-border bg-card px-3 py-2 text-body text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {line.text}
          </Link>
        </li>
      ))}
    </TodaySection>
  );
}

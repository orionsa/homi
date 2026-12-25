import { getTranslations } from "next-intl/server";

import { formatMoney } from "@/lib/format";
import type { MonthSummary } from "@/modules/finance";
import { SummaryTiles } from "@/ui";

/**
 * Part 1 (AC-3.2): the month's income, expenses and what's left, spec 003's
 * tiles with the same numbers, and how much of the expenses is estimated or
 * expected.
 */
export async function MonthTiles({
  summary,
  withExpenses,
}: {
  summary: MonthSummary;
  /** Off when the summary card has them (spec 012, AC-3.5). */
  withExpenses: boolean;
}) {
  const t = await getTranslations("money");
  const notYetReal = summary.expected + summary.estimated;
  return (
    <SummaryTiles
      income={summary.income}
      expenses={withExpenses ? summary.expenses : undefined}
      left={summary.left}
      labels={{
        income: t("summary.income"),
        expenses: t("summary.expenses"),
        left: t("summary.left"),
      }}
      expensesNote={
        notYetReal > 0 ? t("summary.notYetReal", { amount: formatMoney(notYetReal) }) : undefined
      }
      estimatesMark={summary.includesEstimates ? t("summary.includesEstimates") : undefined}
    />
  );
}

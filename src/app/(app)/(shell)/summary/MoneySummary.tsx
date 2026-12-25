import { getTranslations } from "next-intl/server";

import { formatMoney } from "@/lib/format";
import type { Dashboard } from "@/modules/finance";
import { SummaryBars, SummaryCard } from "@/ui";

import { moneySummary } from "./money";

/**
 * Money's summary card (spec 012, AC-3.5): the month's expenses, how much of
 * them isn't real yet, and what's left in the budgets, or how far over.
 */
export async function MoneySummary({ dashboard }: { dashboard: Dashboard }) {
  const summary = moneySummary(dashboard);
  if (!summary) return null;
  const t = await getTranslations("summary.money");
  const money = await getTranslations("money.summary");
  const { expenses, notYetReal, budget } = summary;
  const note = notYetReal > 0 ? money("notYetReal", { amount: formatMoney(notYetReal) }) : null;
  const over = budget && budget.over > 0 ? t("over", { amount: formatMoney(budget.over) }) : null;
  const left = budget && !over ? t("left", { amount: formatMoney(budget.left) }) : null;
  const first = `${money("expenses")}: ${formatMoney(expenses)}${note ? `, ${note}` : ""}.`;
  return (
    <SummaryCard
      label={money("expenses")}
      value={formatMoney(expenses)}
      chip={over ?? undefined}
      details={[left, note].filter((each) => each !== null)}
      sentence={[first, (over ?? left) ? `${over ?? left}.` : null].filter(Boolean).join(" ")}
      bars={budget ? <SummaryBars kind="share" {...budget.bars} /> : undefined}
    />
  );
}

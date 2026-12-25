import type { BudgetProgress, MonthSummary } from "@/modules/finance";
import { shareBars } from "@/ui";

/** How many bars the budgets' share is drawn with. */
export const BUDGET_BARS = 20;

export type MoneySummary = {
  /** The month's expenses, in agorot. */
  expenses: number;
  /** How much of them is estimated or expected. */
  notYetReal: number;
  /** Null in a month without budgets: the number stands alone. */
  budget: {
    /** What's left of the month's budgets, or how much was spent over them (then `left` is 0). */
    left: number;
    over: number;
    bars: { of: number; filled: number; hatched: number };
  } | null;
};

/**
 * Money's summary card (spec 012, AC-3.5, AC-3.6; contracts/
 * summary-cards.md "Money, the month"), from the very numbers the screen's
 * charts and Budgets part show. What's left and the bars count only
 * categories with a budget. Null for an empty month, which has its own words.
 */
export function moneySummary({
  summary,
  budgets,
}: {
  summary: Pick<MonthSummary, "income" | "expenses" | "expected" | "estimated">;
  budgets: {
    rows: Pick<BudgetProgress["rows"][number], "notYetReal">[];
    total: BudgetProgress["total"];
  };
}): MoneySummary | null {
  if (summary.income === 0 && summary.expenses === 0) return null;
  const { total } = budgets;
  return {
    expenses: summary.expenses,
    notYetReal: summary.expected + summary.estimated,
    budget: total && {
      left: Math.max(total.budget - total.spent, 0),
      over: Math.max(total.spent - total.budget, 0),
      bars: {
        of: BUDGET_BARS,
        ...shareBars({
          of: BUDGET_BARS,
          value: total.spent,
          max: total.budget,
          estimate: budgets.rows.reduce((sum, row) => sum + row.notYetReal, 0),
        }),
      },
    },
  };
}

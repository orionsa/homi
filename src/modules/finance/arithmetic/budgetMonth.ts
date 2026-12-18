import type { Month } from "@/lib/months";

/**
 * The budget rules (spec 009; research R1, R3; contracts/finance-module.md,
 * `BudgetProgress`). Pure functions over whole agorot, so nothing is lost to
 * rounding.
 *
 * In plain words:
 *
 * - A category's budget for a month is the one set in that month or the
 *   latest one before it. A row with no amount means "no budget from this
 *   month on", so a budget can end and later start again.
 * - An alert threshold (80% or 100%) is reached when spending is at least
 *   that share of the budget, compared in whole agorot.
 * - When a change reaches both thresholds at once, only the 100% alert is
 *   sent (AC-2.3).
 * - The percentage shown is rounded down, so it never says 80% before 80%
 *   is reached. The tone is "warning" from 80% and "over" above 100%.
 *
 * Worked example: a ₪800 budget (80,000 agorot). ₪639.99 spent is 79% and
 * normal; ₪640 is 80%, warning, and reaches the 80% threshold; ₪800 is 100%,
 * still warning, and reaches both; ₪800.01 is 100%, over.
 */

/** One `finance.budgets` row of a category: from `startsOn` on, `amount` (null: no budget). */
export type BudgetRow = { startsOn: Month; amount: number | null };

export type BudgetThreshold = 80 | 100;

export type BudgetTone = "normal" | "warning" | "over";

/**
 * The category's budget for `month`: the amount of the row with the latest
 * `startsOn` on or before it, or null when there's no such row or its amount
 * is null (research R1).
 */
export function budgetFor(rows: readonly BudgetRow[], month: Month): number | null {
  let latest: BudgetRow | null = null;
  for (const row of rows) {
    if (row.startsOn > month) continue;
    if (latest === null || row.startsOn > latest.startsOn) latest = row;
  }
  return latest?.amount ?? null;
}

/** The thresholds `spent` has reached: none, 80, or both (research R3). */
export function thresholdsReached(spent: number, budget: number): BudgetThreshold[] {
  assertBudget(budget);
  const reached: BudgetThreshold[] = [];
  if (spent * 100 >= budget * 80) reached.push(80);
  if (spent * 100 >= budget * 100) reached.push(100);
  return reached;
}

/**
 * The one alert to send for the thresholds a change newly claimed: 100 when
 * 100 was claimed, else 80 when 80 was, else none (AC-2.3).
 */
export function alertToSend(claimed: readonly BudgetThreshold[]): BudgetThreshold | null {
  if (claimed.includes(100)) return 100;
  if (claimed.includes(80)) return 80;
  return null;
}

/** Spending as a whole percentage of the budget, rounded down. */
export function budgetPercent(spent: number, budget: number): number {
  assertBudget(budget);
  return Math.floor((spent * 100) / budget);
}

/** `normal` under 80%, `warning` from 80% up to 100%, `over` above 100%. */
export function budgetTone(spent: number, budget: number): BudgetTone {
  assertBudget(budget);
  if (spent > budget) return "over";
  if (spent * 100 >= budget * 80) return "warning";
  return "normal";
}

function assertBudget(budget: number): void {
  if (!Number.isSafeInteger(budget) || budget <= 0) {
    throw new Error(`A budget is a whole number of agorot above 0, not ${budget}`);
  }
}

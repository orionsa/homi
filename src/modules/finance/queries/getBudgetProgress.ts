import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { firstDayOf, type Month } from "@/lib/months";

import {
  budgetFor,
  budgetPercent,
  budgetTone,
  type BudgetRow,
  type BudgetTone,
} from "../arithmetic/budgetMonth";
import type { MonthSummary } from "../arithmetic/summarizeMonth";
import { requireMember } from "../current";
import { monthSchema } from "../schemas";
import { monthSummaries, type TotalsHouse } from "./monthTotals";

/**
 * Budgets' progress in a month (spec 009, AC-4.1–4.6; contracts
 * `BudgetProgress`), for the dashboard's bars and Today.
 */
export type BudgetProgress = {
  rows: {
    categoryId: string;
    budget: number;
    /** The category's month total, as the dashboard's (real + expected + estimated). */
    spent: number;
    /** Its expected or estimated part, drawn hatched. */
    notYetReal: number;
    /** spent × 100 ÷ budget, rounded down. */
    percent: number;
    tone: BudgetTone;
    /** The category is hidden (AC-1.5). */
    hidden: boolean;
  }[];
  /** The month's spending in budgeted categories against their budgets; null with no budgets. */
  total: { spent: number; budget: number } | null;
};

/** Each budgeted category's progress in `month`, largest percentage first. */
export async function getBudgetProgress(tx: Transaction, month: string): Promise<BudgetProgress> {
  const { house } = await requireMember(tx);
  const which = monthSchema.parse(month);
  const { summaries } = await monthSummaries(tx, house, [which]);
  return budgetProgressIn(tx, house, which, summaries.get(which)!);
}

/**
 * The progress, given the month's summary the caller already has (the
 * dashboard reads it once for everything).
 *
 * - Each category that isn't deleted and has a budget that month (the
 *   latest budget row on or before it, research R1), hidden ones included.
 *   A deleted category's budget rows stay but are ignored.
 * - Spent is the category's month total in the summary, so a bar always
 *   equals the pie's slice (AC-4.2).
 * - Largest percentage first, then the house's category order.
 */
export async function budgetProgressIn(
  tx: Transaction,
  house: TotalsHouse,
  month: Month,
  summary: MonthSummary,
): Promise<BudgetProgress> {
  const rows = await tx
    .selectFrom("finance.budgets as b")
    .innerJoin("finance.categories as c", "c.id", "b.category_id")
    .select([
      "b.category_id",
      sql<string>`to_char(b.starts_on, 'YYYY-MM')`.as("starts_on"),
      "b.amount",
      "c.hidden",
      "c.sort_order",
    ])
    .where("b.house_id", "=", house.id)
    .where("b.deleted_at", "is", null)
    .where("c.deleted_at", "is", null)
    .where(sql<boolean>`b.starts_on <= ${firstDayOf(month)}::date`)
    .execute();

  const byCategory = new Map<string, { rows: BudgetRow[]; hidden: boolean; sortOrder: number }>();
  for (const row of rows) {
    const entry = byCategory.get(row.category_id) ?? {
      rows: [],
      hidden: row.hidden,
      sortOrder: row.sort_order,
    };
    entry.rows.push({
      startsOn: row.starts_on,
      amount: row.amount === null ? null : toAgorot(row.amount),
    });
    byCategory.set(row.category_id, entry);
  }

  const totals = new Map(summary.categories.map((each) => [each.categoryId, each]));
  const progress: (BudgetProgress["rows"][number] & { sortOrder: number })[] = [];
  for (const [categoryId, entry] of byCategory) {
    const budget = budgetFor(entry.rows, month);
    if (budget === null) continue;
    const spent = totals.get(categoryId)?.total ?? 0;
    progress.push({
      categoryId,
      budget,
      spent,
      notYetReal: totals.get(categoryId)?.notYetReal ?? 0,
      percent: budgetPercent(spent, budget),
      tone: budgetTone(spent, budget),
      hidden: entry.hidden,
      sortOrder: entry.sortOrder,
    });
  }
  // Largest percentage first; the exact share decides between equal
  // rounded percentages; then the house's category order.
  // (Compared as BigInt: two amounts multiplied can pass 2^53.)
  const share = (a: { spent: number; budget: number }, b: { spent: number; budget: number }) => {
    const left = BigInt(b.spent) * BigInt(a.budget);
    const right = BigInt(a.spent) * BigInt(b.budget);
    return left > right ? 1 : left < right ? -1 : 0;
  };
  progress.sort(
    (a, b) => share(a, b) || a.sortOrder - b.sortOrder || a.categoryId.localeCompare(b.categoryId),
  );

  return {
    rows: progress.map(({ sortOrder: _sortOrder, ...row }) => row),
    total:
      progress.length === 0
        ? null
        : {
            spent: progress.reduce((sum, row) => sum + row.spent, 0),
            budget: progress.reduce((sum, row) => sum + row.budget, 0),
          },
  };
}

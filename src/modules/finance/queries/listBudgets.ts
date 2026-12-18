import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { firstDayOf, monthOf, todayIn } from "@/lib/months";

import { budgetFor, type BudgetRow } from "../arithmetic/budgetMonth";
import { requireMember } from "../current";
import { listCategories, type Category } from "./listCategories";

/** A category on the Budgets screen (spec 009, AC-1.1, AC-1.5). */
export type BudgetSetting = Category & {
  /** Its budget this month, in agorot, or null for "No budget". */
  amount: number | null;
  /** Whether this month has its own budget row (set or changed this month). */
  changedThisMonth: boolean;
};

/**
 * The Budgets screen's list (spec 009, AC-1.1, AC-1.5): every category that
 * isn't deleted, in the house's order, each with the budget that applies
 * this month (research R1). Hidden categories are listed only when they
 * have a budget this month; the screen shows them apart.
 */
export async function listBudgets(tx: Transaction): Promise<BudgetSetting[]> {
  const { house } = await requireMember(tx);
  const month = monthOf(todayIn(house.timeZone));
  const categories = await listCategories(tx, { includeHidden: true });

  const rows = await tx
    .selectFrom("finance.budgets")
    .select(["category_id", sql<string>`to_char(starts_on, 'YYYY-MM')`.as("starts_on"), "amount"])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .where(sql<boolean>`starts_on <= ${firstDayOf(month)}::date`)
    .execute();
  const byCategory = new Map<string, BudgetRow[]>();
  for (const row of rows) {
    const list = byCategory.get(row.category_id) ?? [];
    list.push({
      startsOn: row.starts_on,
      amount: row.amount === null ? null : toAgorot(row.amount),
    });
    byCategory.set(row.category_id, list);
  }

  return categories
    .map((category) => {
      const own = byCategory.get(category.id) ?? [];
      return {
        ...category,
        amount: budgetFor(own, month),
        changedThisMonth: own.some((row) => row.startsOn === month),
      };
    })
    .filter((setting) => !setting.hidden || setting.amount !== null);
}

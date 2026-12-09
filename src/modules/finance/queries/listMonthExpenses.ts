import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { firstDayOf, type Day } from "@/lib/months";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { requireMember } from "../current";
import { idSchema, monthSchema } from "../schemas";

export type MonthExpense = {
  id: string;
  /** What it finally cost in this month: its part minus its share of refunds (AC-2.2). */
  amount: number;
  paidOn: Day;
  categoryId: string;
  isMust: boolean;
  description: string | null;
  paidBy: string;
  /** The payer's name, photo and colour; "former member" when they left (AC-3.7 of spec 002). */
  payer: MemberLabel | null;
  source: string;
  /** Some of it was refunded (AC-1.5). */
  refunded: boolean;
};

/**
 * One month's expenses (spec 003, AC-1.5): newest date first, optionally
 * only one category. Each shows what it finally cost in that month (a spread
 * expense shows its part). Deleted expenses aren't listed.
 */
export async function listMonthExpenses(
  tx: Transaction,
  month: string,
  options: { categoryId?: string } = {},
): Promise<MonthExpense[]> {
  const { house } = await requireMember(tx);
  const which = monthSchema.parse(month);
  const categoryId =
    options.categoryId === undefined ? undefined : idSchema.parse(options.categoryId);

  let query = tx
    .selectFrom("finance.expense_months as em")
    .innerJoin("finance.expenses as e", "e.id", "em.expense_id")
    .select([
      "e.id",
      sql<string>`em.amount - em.refunded`.as("amount"),
      sql<string>`em.refunded`.as("refunded"),
      sql<string>`e.paid_on::text`.as("paid_on"),
      "e.category_id",
      "e.is_must",
      "e.description",
      "e.paid_by",
      "e.source",
    ])
    .where("em.house_id", "=", house.id)
    .where(sql<boolean>`em.month = ${firstDayOf(which)}::date`)
    .where("em.deleted_at", "is", null)
    .where("e.deleted_at", "is", null)
    .orderBy("e.paid_on", "desc")
    .orderBy("e.created_at", "desc")
    .orderBy("e.id");
  if (categoryId !== undefined) query = query.where("e.category_id", "=", categoryId);
  const rows = await query.execute();

  const labels = await getMemberLabels(
    tx,
    rows.map((row) => row.paid_by),
  );
  return rows.map((row) => ({
    id: row.id,
    amount: toAgorot(row.amount),
    paidOn: row.paid_on,
    categoryId: row.category_id,
    isMust: row.is_must,
    description: row.description,
    paidBy: row.paid_by,
    payer: labels.get(row.paid_by) ?? null,
    source: row.source,
    refunded: toAgorot(row.refunded) > 0,
  }));
}

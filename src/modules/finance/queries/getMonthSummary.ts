import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { firstDayOf, todayIn } from "@/lib/months";

import { summarizeMonth, type MonthSummary } from "../arithmetic/summarizeMonth";
import { requireMember } from "../current";
import { monthSchema } from "../schemas";
import { billPartsIn, loadBills } from "./loadBills";

/**
 * One month at a glance (spec 003, AC-2.1–2.5; research R14): income,
 * expenses and what's left, how much of the expenses is expected or
 * estimated, by category and must or nice-to-have.
 *
 * - **Real amounts** are added up by the database: each expense's part in
 *   the month minus its share of refunds, for expenses that aren't deleted.
 * - **Unpaid bills' parts** come from the bill-periods rule (`billPartsIn`).
 * - **Income** is the month's income entries that aren't deleted.
 *
 * `summarizeMonth` puts them together, so category totals and must plus
 * nice-to-have each add up exactly to the expenses.
 */
export async function getMonthSummary(tx: Transaction, month: string): Promise<MonthSummary> {
  const { house } = await requireMember(tx);
  const which = monthSchema.parse(month);
  const firstDay = firstDayOf(which);

  const real = await tx
    .selectFrom("finance.expense_months as em")
    .innerJoin("finance.expenses as e", "e.id", "em.expense_id")
    .select(["e.category_id", "e.is_must", sql<string>`sum(em.amount - em.refunded)`.as("amount")])
    .where("em.house_id", "=", house.id)
    .where(sql<boolean>`em.month = ${firstDay}::date`)
    .where("em.deleted_at", "is", null)
    .where("e.deleted_at", "is", null)
    .groupBy(["e.category_id", "e.is_must"])
    .execute();

  const income = await tx
    .selectFrom("finance.income_entries")
    .select(sql<string>`coalesce(sum(amount), 0)`.as("total"))
    .where("house_id", "=", house.id)
    .where(sql<boolean>`month = ${firstDay}::date`)
    .where("deleted_at", "is", null)
    .executeTakeFirstOrThrow();

  const categories = await tx
    .selectFrom("finance.categories")
    .select("id")
    .where("house_id", "=", house.id)
    .orderBy("sort_order")
    .orderBy("id")
    .execute();

  const bills = await loadBills(tx, house.id);
  const billParts = billPartsIn(bills, which, todayIn(house.timeZone));

  return summarizeMonth({
    real: real.map((row) => ({
      categoryId: row.category_id,
      isMust: row.is_must,
      amount: toAgorot(row.amount),
    })),
    billParts,
    income: toAgorot(income.total),
    categoryOrder: categories.map((category) => category.id),
  });
}

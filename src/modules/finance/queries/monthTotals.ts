import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { firstDayOf, todayIn, type Month } from "@/lib/months";

import { summarizeMonth, type MonthSummary, type RealPart } from "../arithmetic/summarizeMonth";
import { billPartsIn, loadBills } from "./loadBills";

/** The caller's house (from `requireMember`): its id, and its time zone for "today". */
export type TotalsHouse = { id: string; timeZone: string };

/**
 * Spec 003's month summary for one month or many (spec 009, research R5):
 * the one place the month summary, the dashboard and its trend get their
 * numbers from, so they can never disagree.
 *
 * For all the months asked at once, it reads:
 * - **real amounts**: one query over the month rows, grouped by month,
 *   category and must (each expense's part minus its share of refunds, for
 *   expenses that aren't deleted);
 * - **income**: one query over the income entries, grouped by month;
 * - **bills**: `loadBills` once, then each month's unpaid parts in memory;
 *
 * and puts each month together with `summarizeMonth`.
 *
 * `firstMonth` is the house's first month with any expense row or income
 * entry (null when it has none yet).
 */
export async function monthSummaries(
  tx: Transaction,
  house: TotalsHouse,
  months: readonly Month[],
): Promise<{
  summaries: Map<Month, MonthSummary>;
  firstMonth: Month | null;
  /** The house's category ids in its order (to break ties). */
  categoryOrder: string[];
}> {
  const houseId = house.id;
  const asked = [...new Set(months)];
  const firstDays = asked.map(firstDayOf);

  const real =
    asked.length === 0
      ? []
      : await tx
          .selectFrom("finance.expense_months as em")
          .innerJoin("finance.expenses as e", "e.id", "em.expense_id")
          .select([
            sql<string>`to_char(em.month, 'YYYY-MM')`.as("month"),
            "e.category_id",
            "e.is_must",
            sql<string>`sum(em.amount - em.refunded)`.as("amount"),
          ])
          .where("em.house_id", "=", houseId)
          .where(sql<boolean>`em.month = any(${firstDays}::date[])`)
          .where("em.deleted_at", "is", null)
          .where("e.deleted_at", "is", null)
          .groupBy(["em.month", "e.category_id", "e.is_must"])
          .execute();

  const income =
    asked.length === 0
      ? []
      : await tx
          .selectFrom("finance.income_entries")
          .select([
            sql<string>`to_char(month, 'YYYY-MM')`.as("month"),
            sql<string>`sum(amount)`.as("total"),
          ])
          .where("house_id", "=", houseId)
          .where(sql<boolean>`month = any(${firstDays}::date[])`)
          .where("deleted_at", "is", null)
          .groupBy("month")
          .execute();

  const firstMonth = await firstMonthOf(tx, houseId);

  const categories = await tx
    .selectFrom("finance.categories")
    .select("id")
    .where("house_id", "=", houseId)
    .orderBy("sort_order")
    .orderBy("id")
    .execute();
  const categoryOrder = categories.map((category) => category.id);

  const today = todayIn(house.timeZone);
  const bills = await loadBills(tx, houseId);

  const realByMonth = new Map<Month, RealPart[]>();
  for (const row of real) {
    const parts = realByMonth.get(row.month) ?? [];
    parts.push({ categoryId: row.category_id, isMust: row.is_must, amount: toAgorot(row.amount) });
    realByMonth.set(row.month, parts);
  }
  const incomeByMonth = new Map(income.map((row) => [row.month, toAgorot(row.total)]));

  const summaries = new Map<Month, MonthSummary>();
  for (const month of asked) {
    summaries.set(
      month,
      summarizeMonth({
        real: realByMonth.get(month) ?? [],
        billParts: billPartsIn(bills, month, today),
        income: incomeByMonth.get(month) ?? 0,
        categoryOrder,
      }),
    );
  }
  return { summaries, firstMonth, categoryOrder };
}

/** The house's first month with any expense row or income entry; null when it has none yet. */
export async function firstMonthOf(tx: Transaction, houseId: string): Promise<Month | null> {
  const first = await sql<{ month: string | null }>`
    select to_char(least(
      (select min(em.month) from finance.expense_months em
         join finance.expenses e on e.id = em.expense_id
       where em.house_id = ${houseId} and em.deleted_at is null and e.deleted_at is null),
      (select min(i.month) from finance.income_entries i
       where i.house_id = ${houseId} and i.deleted_at is null)
    ), 'YYYY-MM') as month`.execute(tx);
  return first.rows[0]?.month ?? null;
}

/**
 * The months' summaries for the dashboard, its trend and the charts built on
 * them (contracts/finance-module.md): `null` for a month before the house's
 * first month with any expense row or income entry, so it's drawn as "no
 * data" and not as zero (AC-3.5). A house with no such row yet has no data
 * in any month.
 */
export async function monthTotals(
  tx: Transaction,
  house: TotalsHouse,
  months: readonly Month[],
): Promise<Map<Month, MonthSummary | null>> {
  const { summaries, firstMonth } = await monthSummaries(tx, house, months);
  const totals = new Map<Month, MonthSummary | null>();
  for (const [month, summary] of summaries) {
    totals.set(month, firstMonth !== null && month >= firstMonth ? summary : null);
  }
  return totals;
}

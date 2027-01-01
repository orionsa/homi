import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { addMonths, firstDayOf, monthOf, type Day, type Month } from "@/lib/months";
import { listActiveMemberIds } from "@/modules/identity";

/**
 * Adding recurring income's monthly entries (spec 003, AC-4.2; research R8):
 * the one place that does.
 *
 * For every recurring income of the house that isn't deleted, every month
 * from its start (or the month it was restored) up to this month (and its
 * end month) gets one entry with that month's amount, unless it already has
 * one. "Already has one" includes a deleted entry: the unique row per income
 * and month (deleted rows included) makes it impossible to add a month twice
 * or bring a deleted one back, even when two runs overlap. Missed months are
 * caught up. Income of a member who is no longer in the house gets nothing
 * (a safety net under ending it on removal, research R9).
 *
 * Runs right after recurring income is created or restored, and before a
 * screen with income or the balance is read (`addMissingIncome`), both in the
 * person's own transaction; and in the hourly job for every house.
 *
 * Since it runs each time such a screen opens, it reads which months are
 * there first and adds only the missing ones: usually it writes nothing.
 *
 * @returns how many entries were added
 */
export async function addDueIncome(tx: Transaction, houseId: string, today: Day): Promise<number> {
  const thisMonth = monthOf(today);
  const incomes = await tx
    .selectFrom("finance.incomes")
    .select([
      "id",
      "member_id",
      sql<string>`to_char(starts_month, 'YYYY-MM')`.as("starts_month"),
      sql<string | null>`to_char(ends_month, 'YYYY-MM')`.as("ends_month"),
      sql<string | null>`to_char(resumes_month, 'YYYY-MM')`.as("resumes_month"),
    ])
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    // The same order every time, so two runs at once can't block each other.
    .orderBy("id")
    .execute();
  if (incomes.length === 0) return 0;

  const versions = await tx
    .selectFrom("finance.income_versions")
    .select([
      "income_id",
      sql<string>`to_char(effective_month, 'YYYY-MM')`.as("effective_month"),
      "amount",
    ])
    .where(
      "income_id",
      "in",
      incomes.map((income) => income.id),
    )
    .where("deleted_at", "is", null)
    .orderBy("effective_month")
    .execute();
  const active = await listActiveMemberIds(tx, houseId);
  // Deleted entries count as there, so a deleted month isn't added again.
  const entries = await tx
    .selectFrom("finance.income_entries")
    .select(["income_id", sql<string>`to_char(month, 'YYYY-MM')`.as("month")])
    .where(
      "income_id",
      "in",
      incomes.map((income) => income.id),
    )
    .execute();
  const there = new Set(entries.map((entry) => `${entry.income_id} ${entry.month}`));

  let added = 0;
  for (const income of incomes) {
    if (income.member_id !== null && !active.has(income.member_id)) continue;
    const own = versions.filter((version) => version.income_id === income.id);
    const from: Month =
      income.resumes_month !== null && income.resumes_month > income.starts_month
        ? income.resumes_month
        : income.starts_month;
    const to: Month =
      income.ends_month !== null && income.ends_month < thisMonth ? income.ends_month : thisMonth;
    for (let month = from; month <= to; month = addMonths(month, 1)) {
      if (there.has(`${income.id} ${month}`)) continue;
      const version = own.filter((each) => each.effective_month <= month).at(-1);
      if (!version) continue;
      const result = await tx
        .insertInto("finance.income_entries")
        .values({
          house_id: houseId,
          source: "recurring",
          income_id: income.id,
          member_id: income.member_id,
          month: firstDayOf(month),
          received_on: firstDayOf(month),
          amount: toAgorot(version.amount),
        })
        .onConflict((conflict) => conflict.columns(["income_id", "month"]).doNothing())
        .executeTakeFirst();
      added += Number(result.numInsertedOrUpdatedRows ?? 0n);
    }
  }
  return added;
}

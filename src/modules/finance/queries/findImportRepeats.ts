import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { firstDayOf, lastDayOf } from "@/lib/months";
import type { ImportRepeats } from "@/lib/sheet-import";

import { requireAdult } from "../current";
import { monthSchema } from "../schemas";

/**
 * What's already in Homi in a month, for an import's "Already in Homi?" (spec
 * 015, AC-3.7; research R7): how many expenses there are of each category and
 * amount, and how many incomes of each person and amount.
 *
 * An expense counts in the month it was paid, with the amount paid, before
 * refunds, bill payments included. An estimate of a bill isn't an expense yet.
 */
export async function findImportRepeats(
  tx: Transaction,
  month: string,
): Promise<ImportRepeats & { lastImportedAt: Date | null }> {
  const { house } = await requireAdult(tx);
  const which = monthSchema.parse(month);
  const first = firstDayOf(which);
  const count = sql<number>`count(*)::int`.as("count");

  const expenses = await tx
    .selectFrom("finance.expenses")
    .select(["category_id", "amount", count])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .where(sql<boolean>`paid_on between ${first}::date and ${lastDayOf(which)}::date`)
    .groupBy(["category_id", "amount"])
    .execute();
  const incomes = await tx
    .selectFrom("finance.income_entries")
    .select(["member_id", "amount", count])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .where(sql<boolean>`month = ${first}::date`)
    .groupBy(["member_id", "amount"])
    .execute();
  const last = await tx
    .selectFrom("finance.imports")
    .select("created_at")
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .where(sql<boolean>`month = ${first}::date`)
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();

  return {
    expenses: expenses.map((row) => ({
      categoryId: row.category_id,
      amount: toAgorot(row.amount),
      count: row.count,
    })),
    incomes: incomes.map((row) => ({
      memberId: row.member_id,
      amount: toAgorot(row.amount),
      count: row.count,
    })),
    lastImportedAt: last?.created_at ?? null,
  };
}

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { firstDayOf, type Month } from "@/lib/months";

/** A store's month on the dashboard (spec 009, AC-5.1, AC-5.2). */
export type StoreTotal = {
  storeId: string;
  name: string;
  /** What its expenses finally cost in the month (paid minus refunds). */
  spent: number;
  /** Shopping trips with an expense at this store in the month. */
  trips: number;
  /** The trips' expenses ÷ trips, to the nearest agora; null without trips. */
  averagePerTrip: number | null;
};

/**
 * The month's spending per store, largest first (research R7). Worked out
 * from finance's own rows, so finance never reads shopping's tables:
 * - **spending**: the month rows of the store's expenses that aren't deleted;
 * - **trips**: how many different shopping trips (`source = 'shopping'`,
 *   counted by `source_id`) have an expense there in the month;
 * - **average per trip**: only those trip expenses, divided by the trips.
 *   An expense with a store that didn't come from a trip counts in the
 *   spending but not in the average.
 *
 * A store whose month comes to ₪0 (fully refunded) isn't listed.
 */
export async function storeTotals(
  tx: Transaction,
  houseId: string,
  month: Month,
): Promise<StoreTotal[]> {
  const rows = await tx
    .selectFrom("finance.expense_months as em")
    .innerJoin("finance.expenses as e", "e.id", "em.expense_id")
    .innerJoin("finance.stores as s", "s.id", "e.store_id")
    .select([
      "s.id",
      "s.name",
      sql<string>`sum(em.amount - em.refunded)`.as("spent"),
      sql<string>`coalesce(sum(em.amount - em.refunded) filter (where e.source = 'shopping'), 0)`.as(
        "trip_spent",
      ),
      sql<number>`count(distinct e.source_id) filter (where e.source = 'shopping')::int`.as(
        "trips",
      ),
    ])
    .where("em.house_id", "=", houseId)
    .where(sql<boolean>`em.month = ${firstDayOf(month)}::date`)
    .where("em.deleted_at", "is", null)
    .where("e.deleted_at", "is", null)
    .groupBy(["s.id", "s.name"])
    .execute();

  return rows
    .map((row) => {
      const trips = Number(row.trips);
      const tripSpent = toAgorot(row.trip_spent);
      return {
        storeId: row.id,
        name: row.name,
        spent: toAgorot(row.spent),
        trips,
        averagePerTrip: trips === 0 ? null : Math.round(tripSpent / trips),
      };
    })
    .filter((store) => store.spent > 0)
    .sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));
}

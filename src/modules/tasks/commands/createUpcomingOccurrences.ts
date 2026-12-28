import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { listHousesForJobs } from "@/modules/identity";

import { notifyAskedInSeries } from "../notify";
import { addDays } from "../rules/calendar-layout";
import { makeOccurrences, OCCURRENCES_AHEAD_DAYS, readSeries } from "../series";

/**
 * The `tasks-occurrences` job's work (spec 007, AC-9.2; research R5): for
 * every house that isn't deleted, each repeating task's occurrences from
 * today to 60 days ahead that don't exist yet, each house with its own
 * today. Running it twice adds nothing; a missed day is filled on the next
 * run. Runs in the job's system transaction, so its rows have no member as
 * author ("Homi" in the audit log).
 *
 * @returns how many occurrences were added
 */
export async function createUpcomingOccurrences(
  tx: Transaction,
  now: Date = new Date(),
): Promise<number> {
  let added = 0;
  for (const house of await listHousesForJobs(tx)) {
    const today = todayIn(house.timeZone, now);
    const ahead = addDays(today, OCCURRENCES_AHEAD_DAYS);
    const series = await tx
      .selectFrom("tasks.series")
      .select("id")
      .where("house_id", "=", house.id)
      .where("deleted_at", "is", null)
      // Ended ones (until a date, or "from now on" and deleting end them) have nothing to add.
      .where(sql<boolean>`(ends_on is null or ends_on >= ${today}::date)`)
      .where(sql<boolean>`starts_on <= ${ahead}::date`)
      .orderBy("id")
      .execute();
    for (const { id } of series) {
      const row = await readSeries(tx, house.id, id);
      if (!row) continue;
      added += (await makeOccurrences(tx, house.id, house.timeZone, row, today, ahead)).length;
      // Spec 008 (AC-3.1): someone whose first turn just arrived is asked, once per series.
      await notifyAskedInSeries(tx, house.id, id, null);
    }
  }
  return added;
}

import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

/**
 * Every house that isn't deleted, with its time zone, for scheduled jobs
 * that work house by house (spec 003: the income job, research R8). Only
 * useful in a job's system transaction: in a user transaction row-level
 * security shows the caller's own house at most.
 */
export async function listHousesForJobs(
  tx: Transaction,
): Promise<{ id: string; timeZone: string }[]> {
  const rows = await tx
    .selectFrom("identity.houses")
    .select(["id", "time_zone"])
    .where(notDeleted())
    .orderBy("id")
    .execute();
  return rows.map((row) => ({ id: row.id, timeZone: row.time_zone }));
}

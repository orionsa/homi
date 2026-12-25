import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { idSchema } from "../schemas";

/** An adult's login, and the clock their house lives by. */
export type JobLogin = { memberId: string; userId: string; timeZone: string };

/**
 * The logins of these members (spec 011, research R9), for a scheduled job
 * that then works as each of them, under their own row-level security. Only
 * active adults of houses that aren't deleted: someone who left or was
 * removed, a kid, and everyone in a deleted house are left out.
 *
 * Only useful in a job's system transaction.
 */
export async function listLoginsForJobs(
  tx: Transaction,
  memberIds: readonly string[],
): Promise<JobLogin[]> {
  const ids = idSchema.array().parse([...new Set(memberIds)]);
  if (ids.length === 0) return [];
  const rows = await tx
    .selectFrom("identity.members as m")
    .innerJoin("identity.houses as h", "h.id", "m.house_id")
    .select(["m.id", "m.user_id", "h.time_zone"])
    .where("m.id", "in", ids)
    .where("m.role", "in", ["admin", "adult"])
    .where("m.removed_at", "is", null)
    .where(notDeleted("m.deleted_at"))
    .where(notDeleted("h.deleted_at"))
    .execute();
  return rows.flatMap((row) =>
    row.user_id === null
      ? []
      : [{ memberId: row.id, userId: row.user_id, timeZone: row.time_zone }],
  );
}

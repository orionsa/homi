import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";

/**
 * When a member is removed from the house or leaves it (spec 007, AC-10.3;
 * research R10). Called by the remove and leave actions before identity's own
 * change, in the same transaction, as finance's `endIncomeOf` is (decision
 * #76): identity can't call tasks, since tasks uses identity.
 *
 * - Their Waiting and Accepted tasks go back to the open pool, with no
 *   assignee (data-model.md, "Status changes": memberRemoved).
 * - They leave every rotation; the others keep their order (AC-9.4).
 * - A series they were the fixed assignee of makes its later occurrences open.
 *
 * Deleted tasks and series are released too, so a restored one is open. Done
 * and cancelled tasks, comments, "for whom" and events are unchanged:
 * history keeps their name, shown as "former member".
 */
export async function releaseMemberTasks(tx: Transaction, memberId: string): Promise<void> {
  const { house } = await requireMember(tx);
  const member = idSchema.parse(memberId);

  await tx
    .updateTable("tasks.tasks")
    .set({ status: "open", assignee_id: null, assigned_by: null })
    .where("house_id", "=", house.id)
    .where("assignee_id", "=", member)
    .where("status", "in", ["waiting", "accepted"])
    // Deleted ones too: restored later, they mustn't wait for someone who has gone.
    .execute();

  await tx
    .updateTable("tasks.series_rotation")
    .set({ deleted_at: sql`now()` })
    .where("house_id", "=", house.id)
    .where("member_id", "=", member)
    .where("deleted_at", "is", null)
    .execute();

  await tx
    .updateTable("tasks.series")
    .set({ assignee_id: null })
    .where("house_id", "=", house.id)
    .where("assignee_id", "=", member)
    // Deleted series too, for the same reason.
    .execute();
}

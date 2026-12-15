import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";

/** What money's expense form needs from a task (spec 007, AC-8.2). */
export type TaskForExpense = {
  id: string;
  title: string;
  /** The member it's assigned to, or null for an open task. */
  assigneeId: string | null;
};

/**
 * A task of the caller's house, for "Did this cost anything?" (spec 007,
 * AC-8.2, AC-8.3; research R9): money's form is prefilled from it, and
 * money's save reads it again before linking the expense to it. Anything
 * that isn't one of the house's undeleted tasks (a made-up id, another
 * house's task, a deleted one) gives null, so the page and the save simply
 * ignore it.
 */
export async function getTaskForExpense(
  tx: Transaction,
  id: unknown,
): Promise<TaskForExpense | null> {
  const { house } = await requireMember(tx);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return null;
  const row = await tx
    .selectFrom("tasks.tasks")
    .select(["id", "title", "assignee_id"])
    .where("id", "=", parsed.data)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  return row ? { id: row.id, title: row.title, assigneeId: row.assignee_id } : null;
}

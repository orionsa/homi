import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema, type TaskStatus } from "../schemas";

/** A task as it is now, in short (spec 008, contracts/notifications-module.md). */
export type TaskState = {
  id: string;
  title: string;
  status: TaskStatus;
  assigneeId: string | null;
  /** Deleted: its page says so, with a way to "Deleted tasks" (spec 008, AC-2.7). */
  deleted: boolean;
};

/**
 * A task of the caller's house as it is now, deleted ones included (spec 008,
 * AC-2.7, AC-3.8): what a notification about it opens to, and whether its
 * buttons still apply. Null for an unknown id or another house's task.
 */
export async function getTaskState(tx: Transaction, taskId: unknown): Promise<TaskState | null> {
  const parsed = idSchema.safeParse(taskId);
  if (!parsed.success) return null;
  const { house } = await requireMember(tx);
  const row = await tx
    .selectFrom("tasks.tasks")
    .select(["id", "title", "status", "assignee_id", "deleted_at"])
    .where("id", "=", parsed.data)
    .where("house_id", "=", house.id)
    .executeTakeFirst();
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    status: row.status as TaskStatus,
    assigneeId: row.assignee_id,
    deleted: row.deleted_at !== null,
  };
}

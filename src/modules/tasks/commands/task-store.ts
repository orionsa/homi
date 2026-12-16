import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { TaskError } from "../errors";
import type { TaskStatus, TaskType } from "../schemas";

/** One task row as the commands need it. */
export type LockedTask = {
  id: string;
  type: TaskType;
  status: TaskStatus;
  assigneeId: string | null;
  statusBeforeDone: TaskStatus | null;
  dueOn: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  location: string | null;
  /** The event it's linked to (AC-6.4). */
  eventId: string | null;
  /** An occurrence's series, date and number (research R5), or null. */
  seriesId: string | null;
  occursOn: string | null;
  occurrenceNumber: number | null;
  /** Changed "just this one" (AC-9.6). */
  detached: boolean;
};

/**
 * Reads one of the house's tasks and locks its row until the transaction
 * ends (research R3): two people acting on it at once take turns, and the
 * second sees what the first did. Not found, or deleted when `deleted`
 * isn't asked for: `not-found`.
 */
export async function lockTask(
  tx: Transaction,
  houseId: string,
  id: string,
  options: { deleted?: boolean } = {},
): Promise<LockedTask> {
  const row = await tx
    .selectFrom("tasks.tasks")
    .select([
      "id",
      "type",
      "status",
      "assignee_id",
      "status_before_done",
      sql<string | null>`due_on::text`.as("due_on"),
      "starts_at",
      "ends_at",
      "location",
      "event_id",
      "series_id",
      sql<string | null>`occurs_on::text`.as("occurs_on"),
      "occurrence_number",
      "detached",
      "deleted_at",
    ])
    .where("id", "=", id)
    .where("house_id", "=", houseId)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw new TaskError("not-found");
  if ((row.deleted_at !== null) !== (options.deleted ?? false)) throw new TaskError("not-found");
  return {
    id: row.id,
    type: row.type as TaskType,
    status: row.status as TaskStatus,
    assigneeId: row.assignee_id,
    statusBeforeDone: row.status_before_done as TaskStatus | null,
    dueOn: row.due_on,
    startsAt: row.starts_at === null ? null : new Date(row.starts_at),
    endsAt: row.ends_at === null ? null : new Date(row.ends_at),
    location: row.location,
    eventId: row.event_id,
    seriesId: row.series_id,
    occursOn: row.occurs_on,
    occurrenceNumber: row.occurrence_number,
    detached: row.detached,
  };
}

/**
 * Refuses the action when the task's status isn't the one the person saw:
 * someone else acted on it a moment ago (research R3). The error says what
 * it is now, so the page can say what happened.
 */
export function assertSeen(task: LockedTask, seenStatus: TaskStatus): void {
  if (task.status !== seenStatus) {
    throw new TaskError("changed", { status: task.status, assigneeId: task.assigneeId });
  }
}

/**
 * Sets who a task is for (AC-1.1): members no longer named are soft-deleted
 * from it (kept for the audit log), new ones added.
 */
export async function writeForWhom(
  tx: Transaction,
  houseId: string,
  taskId: string,
  memberIds: readonly string[],
): Promise<void> {
  const current = await tx
    .selectFrom("tasks.task_for_whom")
    .select(["id", "member_id"])
    .where("task_id", "=", taskId)
    .where("deleted_at", "is", null)
    .execute();
  const wanted = new Set(memberIds);
  const gone = current.filter((row) => !wanted.has(row.member_id)).map((row) => row.id);
  if (gone.length > 0) {
    await tx
      .updateTable("tasks.task_for_whom")
      .set({ deleted_at: sql`now()` })
      .where("id", "in", gone)
      .execute();
  }
  const kept = new Set(current.map((row) => row.member_id));
  const added = memberIds.filter((id) => !kept.has(id));
  if (added.length > 0) {
    await tx
      .insertInto("tasks.task_for_whom")
      .values(added.map((member_id) => ({ house_id: houseId, task_id: taskId, member_id })))
      .execute();
  }
}

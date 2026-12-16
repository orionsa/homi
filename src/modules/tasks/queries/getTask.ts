import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { TaskError } from "../errors";
import { allowedButtons, type TaskButton } from "../rules/status";
import { idSchema, type TaskStatus } from "../schemas";
import { photosOf, type TaskPhoto } from "./photo-rows";
import {
  asDate,
  peopleOf,
  selectTaskColumns,
  toSummaries,
  type TaskPerson,
  type TaskSummary,
} from "./task-rows";

/** A comment on a task (AC-7.1, AC-7.2). */
export type TaskComment = {
  id: string;
  /** Null only if identity no longer knows the member. */
  author: TaskPerson | null;
  body: string;
  createdAt: Date;
  /** When it was last edited, or null: the page shows "edited" (AC-7.2). */
  editedAt: Date | null;
  /** Whether the caller wrote it, so may edit or delete it (AC-7.2). */
  mine: boolean;
};

/** One task with everything its page shows (contracts/routes.md `/tasks/[id]`). */
export type TaskDetail = TaskSummary & {
  description: string | null;
  /** An appointment's place (AC-3.1). */
  location: string | null;
  createdBy: TaskPerson | null;
  doneBy: TaskPerson | null;
  cancelledBy: TaskPerson | null;
  /** The buttons the caller may press (AC-1.3, AC-1.6–1.8). Edit and Delete are always offered. */
  buttons: TaskButton[];
  /** Its comments, oldest first (AC-7.1). */
  comments: TaskComment[];
  /** Its photos, oldest first (AC-7.3). */
  photos: TaskPhoto[];
};

/** One of the house's tasks, not deleted; `not-found` otherwise. */
export async function getTask(tx: Transaction, id: string): Promise<TaskDetail> {
  const { member, house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const row = await selectTaskColumns(tx.selectFrom("tasks.tasks"))
    .select([
      "tasks.tasks.description",
      "tasks.tasks.location",
      "tasks.tasks.created_by",
      "tasks.tasks.done_by",
      "tasks.tasks.cancelled_by",
    ])
    .where("tasks.tasks.id", "=", taskId)
    .where("tasks.tasks.house_id", "=", house.id)
    .where("tasks.tasks.deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) throw new TaskError("not-found");
  const [summary] = await toSummaries(tx, house.timeZone, [row]);
  const comments = await tx
    .selectFrom("tasks.comments")
    .select(["id", "author_id", "body", "created_at", "edited_at"])
    .where("task_id", "=", taskId)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  const person = await peopleOf(tx, [
    row.created_by,
    row.assigned_by,
    row.done_by,
    row.cancelled_by,
    ...comments.map((comment) => comment.author_id),
  ]);
  return {
    ...summary!,
    description: row.description,
    location: row.location,
    createdBy: person(row.created_by),
    doneBy: person(row.done_by),
    cancelledBy: person(row.cancelled_by),
    buttons: allowedButtons(
      { status: row.status as TaskStatus, assigneeId: row.assignee_id },
      member.id,
    ),
    comments: comments.map((comment) => ({
      id: comment.id,
      author: person(comment.author_id),
      body: comment.body,
      createdAt: asDate(comment.created_at),
      editedAt: asDate(comment.edited_at),
      mine: comment.author_id === member.id,
    })),
    photos: await photosOf(tx, house.id, { taskId }),
  };
}

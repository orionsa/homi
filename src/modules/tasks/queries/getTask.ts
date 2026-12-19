import type { Reminder } from "../rules/remind-at";
import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { TaskError } from "../errors";
import { allowedButtons, type TaskButton } from "../rules/status";
import { idSchema, type RepeatRule, type TaskStatus } from "../schemas";
import { readSeries, rotationOf, ruleOf } from "../series";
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
  /** Spec 008 (AC-4.1): when its assignee is reminded. */
  reminder: Reminder;
  createdBy: TaskPerson | null;
  doneBy: TaskPerson | null;
  cancelledBy: TaskPerson | null;
  /** The buttons the caller may press (AC-1.3, AC-1.6–1.8). Edit and Delete are always offered. */
  buttons: TaskButton[];
  /** Its comments, oldest first (AC-7.1). */
  comments: TaskComment[];
  /** Its photos, oldest first (AC-7.3). */
  photos: TaskPhoto[];
  /** A renewal task's document (spec 010, research R3), or null. */
  renewalDocumentId: string | null;
  /**
   * For an occurrence of a repeating task (AC-9.1, AC-9.4): its series' rule,
   * who takes turns in order (or its one assignee), and whether this
   * occurrence was changed on its own. Null for any other task, and for one
   * whose series was deleted "from now on".
   */
  repeat: {
    rule: RepeatRule;
    rotation: TaskPerson[];
    assignee: TaskPerson | null;
    detached: boolean;
    /** This occurrence's date, and its number in the series (0 for the first). */
    occursOn: string;
    number: number;
  } | null;
};

/** One of the house's tasks, not deleted; `not-found` otherwise. */
export async function getTask(tx: Transaction, id: string): Promise<TaskDetail> {
  const { member, house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const row = await selectTaskColumns(tx.selectFrom("tasks.tasks"))
    .select([
      "tasks.tasks.description",
      "tasks.tasks.location",
      "tasks.tasks.reminder",
      "tasks.tasks.created_by",
      "tasks.tasks.done_by",
      "tasks.tasks.cancelled_by",
      "tasks.tasks.series_id",
      "tasks.tasks.detached",
      "tasks.tasks.occurrence_number",
      "tasks.tasks.renewal_document_id",
    ])
    .select((eb) => eb.cast<string | null>("tasks.tasks.occurs_on", "text").as("occurs_on"))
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
  const series = row.series_id ? await readSeries(tx, house.id, row.series_id) : undefined;
  const rotation = series ? await rotationOf(tx, series.id) : [];
  const person = await peopleOf(tx, [
    ...rotation,
    series?.assignee_id ?? null,
    row.created_by,
    row.assigned_by,
    row.done_by,
    row.cancelled_by,
    ...comments.map((comment) => comment.author_id),
  ]);
  return {
    ...summary!,
    renewalDocumentId: row.renewal_document_id,
    description: row.description,
    location: row.location,
    reminder: row.reminder as Reminder,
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
    repeat: series
      ? {
          rule: ruleOf(series),
          rotation: rotation.flatMap((id) => person(id) ?? []),
          assignee: series.assignee_id ? person(series.assignee_id) : null,
          detached: row.detached,
          occursOn: row.occurs_on!,
          number: row.occurrence_number!,
        }
      : null,
  };
}

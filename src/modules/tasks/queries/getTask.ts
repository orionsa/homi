import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { TaskError } from "../errors";
import { allowedButtons, type TaskButton } from "../rules/status";
import { idSchema, type TaskStatus } from "../schemas";
import {
  peopleOf,
  selectTaskColumns,
  toSummaries,
  type TaskPerson,
  type TaskSummary,
} from "./task-rows";

/** One task with everything its page shows (contracts/routes.md `/tasks/[id]`). */
export type TaskDetail = TaskSummary & {
  description: string | null;
  createdBy: TaskPerson | null;
  /** Who set the current assignee (AC-2.1). */
  assignedBy: TaskPerson | null;
  doneBy: TaskPerson | null;
  cancelledBy: TaskPerson | null;
  /** The buttons the caller may press (AC-1.3, AC-1.6–1.8). Edit and Delete are always offered. */
  buttons: TaskButton[];
};

/** One of the house's tasks, not deleted; `not-found` otherwise. */
export async function getTask(tx: Transaction, id: string): Promise<TaskDetail> {
  const { member, house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const row = await selectTaskColumns(tx.selectFrom("tasks.tasks"))
    .select([
      "tasks.tasks.description",
      "tasks.tasks.created_by",
      "tasks.tasks.assigned_by",
      "tasks.tasks.done_by",
      "tasks.tasks.cancelled_by",
    ])
    .where("tasks.tasks.id", "=", taskId)
    .where("tasks.tasks.house_id", "=", house.id)
    .where("tasks.tasks.deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) throw new TaskError("not-found");
  const [summary] = await toSummaries(tx, house.timeZone, [row]);
  const person = await peopleOf(tx, [
    row.created_by,
    row.assigned_by,
    row.done_by,
    row.cancelled_by,
  ]);
  return {
    ...summary!,
    description: row.description,
    createdBy: person(row.created_by),
    assignedBy: person(row.assigned_by),
    doneBy: person(row.done_by),
    cancelledBy: person(row.cancelled_by),
    buttons: allowedButtons(
      { status: row.status as TaskStatus, assigneeId: row.assignee_id },
      member.id,
    ),
  };
}

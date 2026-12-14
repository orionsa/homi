import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsTaskErrors } from "../errors";
import { assertActiveMembers } from "../members";
import { forWhomOf } from "../queries/task-rows";
import { idSchema, updateTaskSchema } from "../schemas";
import { assignmentOf } from "./assignment";
import { assertSeen, lockTask, writeForWhom } from "./task-store";

/**
 * Changes a task's fields (spec 007, AC-1.9). Only the fields given change;
 * when two people edit at once, the later save wins (research R3). A change
 * of assignee moves the status (data-model.md "Status changes"), so it's
 * checked against the status the person saw, like the other actions.
 */
export async function updateTask(tx: Transaction, id: string, input: unknown): Promise<void> {
  const { member, house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const changes = updateTaskSchema.parse(input);
  const task = await lockTask(tx, house.id, taskId);
  if (changes.forWhom) {
    // Only newly named members are checked: a former member already on the task may stay.
    const current = new Set((await forWhomOf(tx, [taskId])).get(taskId) ?? []);
    const added = changes.forWhom.filter((memberId) => !current.has(memberId));
    await assertActiveMembers(tx, house.id, added);
  }

  let assignment = null;
  if (changes.assigneeId !== undefined && changes.assigneeId !== task.assigneeId) {
    assertSeen(task, changes.seenStatus ?? task.status);
    assignment = await assignmentOf(tx, task, changes.assigneeId, member.id);
  }

  await refusalsAsTaskErrors(async () => {
    await tx
      .updateTable("tasks.tasks")
      .set({
        ...(changes.title !== undefined ? { title: changes.title } : {}),
        ...(changes.description !== undefined ? { description: changes.description } : {}),
        ...(changes.dueOn !== undefined ? { due_on: changes.dueOn } : {}),
        ...assignment,
      })
      .where("id", "=", taskId)
      .execute();
    if (changes.forWhom) await writeForWhom(tx, house.id, taskId, changes.forWhom);
  });
}

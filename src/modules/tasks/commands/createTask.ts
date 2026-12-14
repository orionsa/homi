import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsTaskErrors } from "../errors";
import { assertActiveMembers } from "../members";
import { createTaskSchema } from "../schemas";
import { assignmentOf } from "./assignment";
import { writeForWhom } from "./task-store";

/**
 * Adds a task (spec 007, AC-1.1, AC-1.2, AC-1.4; contracts/tasks-module.md).
 * Only the title is needed. With no assignee it's Open, in the open pool;
 * choosing yourself makes it Accepted, another adult Waiting for their
 * answer (AC-2.1). Who created it is recorded by the
 * database (`created_by`).
 *
 * @returns the new task's id
 */
export async function createTask(tx: Transaction, input: unknown): Promise<string> {
  const { member, house } = await requireMember(tx);
  const task = createTaskSchema.parse(input);
  const forWhom = task.forWhom ?? [];
  await assertActiveMembers(tx, house.id, forWhom);
  const assignment = await assignmentOf(
    tx,
    { status: "open", assigneeId: null },
    task.assigneeId ?? null,
    member.id,
  );

  return refusalsAsTaskErrors(async () => {
    const { id } = await tx
      .insertInto("tasks.tasks")
      .values({
        house_id: house.id,
        type: task.type,
        title: task.title,
        description: task.description ?? null,
        due_on: task.dueOn ?? null,
        status: "open",
        ...assignment,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await writeForWhom(tx, house.id, id, forWhom);
    return id;
  });
}

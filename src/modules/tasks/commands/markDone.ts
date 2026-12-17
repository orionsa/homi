import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { listActiveMemberIds } from "@/modules/identity";

import { requireMember } from "../current";
import { TaskError } from "../errors";
import { nextStatus } from "../rules/status";
import { idSchema, seenStatusSchema } from "../schemas";
import { withdrawAll } from "../notify";
import { assertSeen, lockTask } from "./task-store";

/**
 * "Mark done" (spec 007, AC-1.6): any adult, on any task not yet done or
 * cancelled. Who and when are kept, and the status before, for "Not done
 * after all".
 */
export async function markDone(tx: Transaction, id: string, input: unknown): Promise<void> {
  const { member, house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const { seenStatus } = seenStatusSchema.parse(input);
  const task = await lockTask(tx, house.id, taskId);
  assertSeen(task, seenStatus);
  if (nextStatus(task.status, "markDone") === null) throw new TaskError("invalid");
  await tx
    .updateTable("tasks.tasks")
    .set({
      status: "done",
      status_before_done: task.status,
      done_at: sql`now()`,
      done_by: member.id,
    })
    .where("id", "=", taskId)
    .execute();
  // Spec 008 (R5): nothing about it applies any more.
  await withdrawAll(tx, [taskId]);
}

/**
 * "Not done after all" (spec 007, AC-1.7): back to the status the task had
 * before it was marked done. If its assignee has left the house since, it
 * goes back to the open pool instead (AC-10.3).
 */
export async function undoDone(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const task = await lockTask(tx, house.id, taskId);
  assertSeen(task, "done");
  const assigneeActive =
    task.assigneeId !== null && (await listActiveMemberIds(tx, house.id)).has(task.assigneeId);
  const back = nextStatus("done", "undoDone", {
    statusBeforeDone: task.statusBeforeDone,
    assigneeActive,
  });
  if (back === null) throw new TaskError("invalid");
  await tx
    .updateTable("tasks.tasks")
    .set({
      status: back,
      status_before_done: null,
      done_at: null,
      done_by: null,
      ...(back === "open" ? { assignee_id: null, assigned_by: null } : {}),
    })
    .where("id", "=", taskId)
    .execute();
}

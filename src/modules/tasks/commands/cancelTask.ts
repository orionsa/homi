import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { TaskError } from "../errors";
import { nextStatus } from "../rules/status";
import { idSchema, seenStatusSchema } from "../schemas";
import { withdrawAll } from "../notify";
import { assertSeen, lockTask } from "./task-store";

/**
 * Cancels a task (spec 007, AC-1.8): any adult, from any status before
 * Done. It leaves the open pool and "My tasks" and is listed in "Done",
 * marked "Cancelled".
 */
export async function cancelTask(tx: Transaction, id: string, input: unknown): Promise<void> {
  const { member, house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const { seenStatus } = seenStatusSchema.parse(input);
  const task = await lockTask(tx, house.id, taskId);
  assertSeen(task, seenStatus);
  if (nextStatus(task.status, "cancel") === null) throw new TaskError("invalid");
  await tx
    .updateTable("tasks.tasks")
    .set({ status: "cancelled", cancelled_at: sql`now()`, cancelled_by: member.id })
    .where("id", "=", taskId)
    .execute();
  // Spec 008 (R5): nothing about it applies any more.
  await withdrawAll(tx, [taskId]);
}

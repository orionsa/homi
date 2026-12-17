import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";
import { withdrawAsking } from "../notify";
import { assignmentOf } from "./assignment";
import { assertSeen, lockTask } from "./task-store";

/**
 * "I'll take it" (spec 007, AC-1.3): an open task becomes Accepted, with the
 * caller as its assignee. When two people take it at once, the first wins;
 * the other is refused with `changed`, saying who has it now (research R3).
 */
export async function takeTask(tx: Transaction, id: string): Promise<void> {
  const { member, house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const task = await lockTask(tx, house.id, taskId);
  assertSeen(task, "open");
  await tx
    .updateTable("tasks.tasks")
    .set({ ...(await assignmentOf(tx, task, member.id, member.id)) })
    .where("id", "=", taskId)
    .execute();
  // Spec 008 (R5): "nobody has taken it" no longer applies.
  await withdrawAsking(tx, [taskId]);
}

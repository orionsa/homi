import type { Transaction } from "@/lib/db/transaction";
import { listMembers } from "@/modules/identity";

import { TaskError } from "../errors";
import { nextStatus, type TaskAction } from "../rules/status";
import type { TaskStatus } from "../schemas";

/** The columns a change of assignee sets. */
export type AssignmentColumns = {
  status: TaskStatus;
  assignee_id: string | null;
  assigned_by: string | null;
  declined_by?: null;
  decline_reason?: null;
};

/**
 * What giving a task to someone, or to nobody, does to it (data-model.md
 * "Status changes"; research R2):
 *
 * - yourself: Accepted, with you as who asked (AC-1.4, AC-2.6);
 * - another adult of the house: Waiting for their answer, with you as who
 *   asked (AC-2.1, AC-2.6); only an active adult or admin (`not-adult`);
 * - nobody: Open (AC-1.2, AC-2.6).
 *
 * Taking or assigning a task clears its last decline (AC-2.5). Returns null
 * when the assignee doesn't change, so nothing moves.
 */
export async function assignmentOf(
  tx: Transaction,
  task: { status: TaskStatus; assigneeId: string | null },
  assigneeId: string | null,
  callerId: string,
): Promise<AssignmentColumns | null> {
  if (assigneeId === task.assigneeId) return null;
  if (assigneeId === null) {
    return { ...moveTo(task.status, "unassign"), assignee_id: null, assigned_by: null };
  }
  const self = assigneeId === callerId;
  if (!self) await assertActiveAdult(tx, assigneeId);
  return {
    ...moveTo(task.status, self ? "assignSelf" : "assignOther"),
    assignee_id: assigneeId,
    assigned_by: callerId,
    declined_by: null,
    decline_reason: null,
  };
}

function moveTo(status: TaskStatus, action: TaskAction): { status: TaskStatus } {
  const next = nextStatus(status, action);
  // Done and cancelled tasks keep who had them.
  if (next === null) throw new TaskError("invalid");
  return { status: next };
}

/** An assignee: an active adult or admin of the house, who signs in (kids can't do tasks). */
export async function assertActiveAdult(tx: Transaction, memberId: string): Promise<void> {
  const member = (await listMembers(tx)).find((each) => each.id === memberId);
  if (!member || !member.hasLogin || member.role === "kid") throw new TaskError("not-adult");
}

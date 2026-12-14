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
 * - yourself: Accepted, with you as who asked (AC-1.4);
 * - nobody: Open (AC-1.2).
 *
 * Taking or assigning a task clears its last decline (AC-2.5). Returns null
 * when the assignee doesn't change, so nothing moves.
 */
export function assignmentOf(
  task: { status: TaskStatus; assigneeId: string | null },
  assigneeId: string | null,
  callerId: string,
): AssignmentColumns | null {
  if (assigneeId === task.assigneeId) return null;
  if (assigneeId === null) {
    return { ...moveTo(task.status, "unassign"), assignee_id: null, assigned_by: null };
  }
  if (assigneeId !== callerId) throw new TaskError("not-adult");
  return {
    ...moveTo(task.status, "assignSelf"),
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

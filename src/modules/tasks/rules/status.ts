import type { TaskStatus } from "../schemas";

/**
 * What moves a task between statuses (spec 007, research R2; data-model.md
 * "Status changes"). Every command asks this one table; the database checks
 * that status and assignee agree whatever the code does (migration 0017).
 * Pure: no database, no dates.
 */

export type TaskAction =
  /** "I'll take it" on an open task (AC-1.3). */
  | "take"
  /** An adult sets themself as the assignee (AC-1.4, AC-2.6). */
  | "assignSelf"
  /** An adult sets another adult as the assignee (AC-2.1, AC-2.6). */
  | "assignOther"
  /** The assignee is removed (AC-2.6). */
  | "unassign"
  /** The assignee accepts (AC-2.3). */
  | "accept"
  /** The assignee declines (AC-2.4). */
  | "decline"
  /** Any adult marks it done (AC-1.6). */
  | "markDone"
  /** "Not done after all" (AC-1.7). */
  | "undoDone"
  /** Any adult cancels it (AC-1.8). */
  | "cancel"
  /** The assignee is removed from the house or leaves it (AC-10.3). */
  | "memberRemoved";

const BEFORE_DONE: readonly TaskStatus[] = ["open", "waiting", "accepted"];
const ASSIGNED: readonly TaskStatus[] = ["waiting", "accepted"];

/** The statuses each action may start from, and where it leads. */
const TABLE: Record<
  Exclude<TaskAction, "undoDone">,
  { from: readonly TaskStatus[]; to: TaskStatus }
> = {
  take: { from: ["open"], to: "accepted" },
  assignSelf: { from: BEFORE_DONE, to: "accepted" },
  assignOther: { from: BEFORE_DONE, to: "waiting" },
  unassign: { from: ASSIGNED, to: "open" },
  accept: { from: ["waiting"], to: "accepted" },
  decline: { from: ["waiting"], to: "open" },
  markDone: { from: BEFORE_DONE, to: "done" },
  cancel: { from: BEFORE_DONE, to: "cancelled" },
  memberRemoved: { from: ASSIGNED, to: "open" },
};

export type UndoContext = {
  /** The status the task had before it was marked done. */
  statusBeforeDone: TaskStatus | null;
  /** Whether its assignee is still an active member (they may have left since). */
  assigneeActive: boolean;
};

/**
 * The status a task goes to, or null when the action isn't allowed from its
 * status. "Not done after all" goes back to the status before; if that had
 * an assignee who has left the house since, the task is open (AC-10.3).
 */
export function nextStatus(
  status: TaskStatus,
  action: TaskAction,
  undo?: UndoContext,
): TaskStatus | null {
  if (action === "undoDone") {
    if (status !== "done" || !undo?.statusBeforeDone) return null;
    const before = undo.statusBeforeDone;
    if (!BEFORE_DONE.includes(before)) return null;
    return ASSIGNED.includes(before) && !undo.assigneeActive ? "open" : before;
  }
  const rule = TABLE[action];
  return rule.from.includes(status) ? rule.to : null;
}

/** The buttons a task's page offers (contracts/routes.md, `/tasks/[id]`). */
export type TaskButton = "take" | "accept" | "decline" | "markDone" | "undoDone" | "cancel";

/**
 * What the caller may do to a task from its page (AC-1.3, AC-1.6–1.8,
 * AC-2.3, AC-2.4, AC-2.7). Accept and Decline are only for the assignee of a
 * waiting task; everyone else sees "Waiting for <name>". Editing and
 * deleting are always offered and aren't listed here.
 */
export function allowedButtons(
  task: { status: TaskStatus; assigneeId: string | null },
  callerId: string,
): TaskButton[] {
  switch (task.status) {
    case "open":
      return ["take", "markDone", "cancel"];
    case "waiting":
      return task.assigneeId === callerId
        ? ["accept", "decline", "markDone", "cancel"]
        : ["markDone", "cancel"];
    case "accepted":
      return ["markDone", "cancel"];
    case "done":
      return ["undoDone"];
    case "cancelled":
      return [];
  }
}

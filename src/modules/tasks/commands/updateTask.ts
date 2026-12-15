import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsTaskErrors, TaskError } from "../errors";
import { assertActiveMembers } from "../members";
import { forWhomOf } from "../queries/task-rows";
import { idSchema, updateTaskSchema } from "../schemas";
import { localDayAndTime } from "../times";
import { appointmentTimes } from "./appointment-times";
import { assignmentOf } from "./assignment";
import { assertLiveEvent } from "./event-store";
import { assertSeen, lockTask, writeForWhom, type LockedTask } from "./task-store";

/**
 * Changes a task's fields (spec 007, AC-1.9). Only the fields given change;
 * when two people edit at once, the later save wins (research R3). A change
 * of assignee moves the status (data-model.md "Status changes"), so it's
 * checked against the status the person saw, like the other actions.
 *
 * Changing the type (AC-3.3): a to-do's due date becomes the appointment's
 * date, which then needs a start time; an appointment's date becomes the
 * to-do's due date, and its times and place are dropped only when the
 * person confirmed (`type-change-needs-confirm` otherwise).
 *
 * Linking a task to an event or unlinking it (`eventId`, AC-6.4) changes
 * nothing else on the task.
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

  if (changes.seenEventId !== undefined && changes.seenEventId !== task.eventId) {
    // Moved to another event (or out of it) a moment ago: say so rather than undo it.
    throw new TaskError("changed", { status: task.status, assigneeId: task.assigneeId });
  }
  if (changes.eventId) await assertLiveEvent(tx, house.id, changes.eventId);

  let assignment = null;
  if (changes.assigneeId !== undefined && changes.assigneeId !== task.assigneeId) {
    // A change of assignee always says what the person saw (research R3).
    if (changes.seenStatus === undefined) throw new TaskError("invalid");
    assertSeen(task, changes.seenStatus);
    assignment = await assignmentOf(tx, task, changes.assigneeId, member.id);
  }

  const when = whenColumns(task, changes, house.timeZone);

  await refusalsAsTaskErrors(async () => {
    await tx
      .updateTable("tasks.tasks")
      .set({
        ...(changes.title !== undefined ? { title: changes.title } : {}),
        ...(changes.description !== undefined ? { description: changes.description } : {}),
        ...(changes.eventId !== undefined ? { event_id: changes.eventId } : {}),
        ...when,
        ...assignment,
      })
      .where("id", "=", taskId)
      .execute();
    if (changes.forWhom) await writeForWhom(tx, house.id, taskId, changes.forWhom);
  });
}

type Changes = ReturnType<typeof updateTaskSchema.parse>;

/** The type, date, times and place after the change (AC-3.1, AC-3.3). */
function whenColumns(task: LockedTask, changes: Changes, timeZone: string) {
  const type = changes.type ?? task.type;
  const wasShown = task.startsAt ? localDayAndTime(task.startsAt, timeZone) : null;

  if (type === "todo") {
    if (task.type === "todo") {
      return changes.dueOn !== undefined ? { due_on: changes.dueOn } : {};
    }
    // An appointment becomes a to-do: its time and place go, once confirmed.
    if (!changes.confirmDrop) throw new TaskError("type-change-needs-confirm");
    return {
      type,
      due_on: changes.dueOn !== undefined ? changes.dueOn : (wasShown?.day ?? null),
      starts_at: null,
      ends_at: null,
      location: null,
    };
  }

  // An appointment: its date (a to-do's due date becomes it), start, end and place.
  const day =
    changes.date ?? (task.type === "appointment" ? wasShown?.day : (changes.dueOn ?? task.dueOn));
  const startTime = changes.startTime ?? (task.type === "appointment" ? wasShown?.time : undefined);
  const unchanged =
    changes.type === undefined &&
    changes.date === undefined &&
    changes.startTime === undefined &&
    changes.endTime === undefined &&
    changes.location === undefined;
  if (task.type === "appointment" && unchanged) return {};
  if (!day || !startTime) throw new TaskError("invalid");
  const endTime =
    changes.endTime !== undefined
      ? changes.endTime
      : task.endsAt
        ? localDayAndTime(task.endsAt, timeZone).time
        : null;
  return {
    type,
    due_on: null,
    ...appointmentTimes(day, startTime, endTime, timeZone),
    location: changes.location !== undefined ? changes.location : task.location,
  };
}

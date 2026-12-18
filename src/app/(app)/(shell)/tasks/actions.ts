"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { safeNext } from "@/lib/safe-next";
import {
  addComment,
  answerTask,
  cancelTask,
  createTask,
  deleteComment,
  deleteTask,
  markDone,
  restoreTask,
  takeTask,
  undoDone,
  updateComment,
  updateTask,
} from "@/modules/tasks";

import { parseRepeatChoice, ruleFromChoice } from "./repeat-form";
import {
  revalidateTasks,
  sendTaskNotifications,
  taskErrorOf,
  tasksAction,
  type TaskFormError,
} from "./tasks-server";

/**
 * The task screens' actions (spec 007, T006; contracts/routes.md
 * `/tasks/…`). Each checks the release switch and the session, then calls
 * the tasks module in one user transaction; the module checks everything
 * again. Refusals come back as translation keys.
 */

export type TaskFormState =
  { error: TaskFormError } | { done: "added" | "saved"; to: string } | null;

/** An optional text field: empty means "not given". */
function text(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);
  return typeof value === "string" ? value : undefined;
}

/**
 * The task as the form sent it (TaskForm): a to-do with its due date, or an
 * appointment with its date, times and place (AC-3.1).
 */
function taskFrom(formData: FormData) {
  const common = {
    title: String(formData.get("title") ?? ""),
    assigneeId: text(formData, "assigneeId") ?? "",
    description: text(formData, "description") ?? "",
    forWhom: formData.getAll("forWhom").map(String),
    // Only a task added from an event's page sends one (AC-6.3); an edit leaves the link as it is.
    ...(text(formData, "eventId") ? { eventId: text(formData, "eventId") } : {}),
    // Spec 008 (AC-4.1): sent once notifications are released; the module checks it.
    ...(text(formData, "reminder") ? { reminder: text(formData, "reminder") } : {}),
  };
  return text(formData, "type") === "appointment"
    ? {
        ...common,
        type: "appointment" as const,
        date: text(formData, "date") ?? "",
        startTime: text(formData, "startTime") ?? "",
        endTime: text(formData, "endTime") ?? "",
        location: text(formData, "location") ?? "",
      }
    : { ...common, type: "todo" as const, dueOn: text(formData, "dueOn") || null };
}

/**
 * The Repeat section (RepeatFields, AC-9.1, AC-9.6): the rule, its first date
 * being the task's own date, and the adults who take turns, in order. Both
 * are left out when not sent (a one-off task, or an occurrence whose rule
 * and turns weren't changed).
 */
function repeatFrom(formData: FormData, task: ReturnType<typeof taskFrom>) {
  const choice = parseRepeatChoice(text(formData, "repeat"));
  // Editing an occurrence: the new rule starts on its own date, even if it was moved "just this one".
  const startsOn =
    text(formData, "occursOn") ?? (task.type === "appointment" ? task.date : (task.dueOn ?? ""));
  const rotation = formData.getAll("rotation").map(String);
  return {
    ...(choice ? { repeat: ruleFromChoice(choice, startsOn) } : {}),
    ...(rotation.length > 0 ? { rotation } : {}),
    // Every adult unticked: the turns end from now on.
    ...(formData.get("rotationNone") === "yes" ? { rotation: null } : {}),
  };
}

/** Adds a task (AC-1.1, AC-1.5) or saves changes to one (AC-1.9); then back where the person came from. */
export async function saveTaskAction(
  _previous: TaskFormState,
  formData: FormData,
): Promise<TaskFormState> {
  const taskId = text(formData, "taskId");
  const back = safeNext(formData.get("back"), taskId ? `/tasks/${taskId}` : "/tasks");
  const user = await tasksAction(taskId ? `/tasks/${taskId}/edit` : "/tasks/new");
  const task = taskFrom(formData);
  const repeat = repeatFrom(formData, task);
  try {
    await withUserTransaction(user, async (tx) => {
      if (taskId) {
        await updateTask(
          tx,
          taskId,
          {
            ...task,
            ...repeat,
            seenStatus: text(formData, "seenStatus"),
            confirmDrop: formData.get("confirmDrop") === "yes",
          },
          // "Just this one" or "From now on" for an occurrence (AC-9.6); the module checks it.
          text(formData, "scope"),
        );
      } else {
        await createTask(tx, { ...task, ...repeat });
      }
    });
  } catch (error) {
    return { error: taskErrorOf(error) };
  }
  revalidateTasks();
  await sendTaskNotifications();
  return { done: taskId ? "saved" : "added", to: back };
}

export type TaskActionResult = { error: TaskFormError } | null;

/** Runs one change to a task in a user transaction; a refusal comes back to the screen. */
async function change(
  taskId: string,
  step: Parameters<typeof withUserTransaction<void>>[1],
): Promise<TaskActionResult> {
  const user = await tasksAction(`/tasks/${taskId}`);
  try {
    await withUserTransaction(user, step);
  } catch (error) {
    return { error: taskErrorOf(error) };
  }
  revalidateTasks();
  await sendTaskNotifications();
  return null;
}

/** "I'll take it" (AC-1.3). */
export async function takeTaskAction(taskId: string): Promise<TaskActionResult> {
  return change(taskId, (tx) => takeTask(tx, taskId));
}

/** Accept or Decline, with an optional reason (AC-2.3, AC-2.4), by the person it waits for. */
export async function answerTaskAction(
  taskId: string,
  answer: "accept" | "decline",
  reason?: string,
): Promise<TaskActionResult> {
  return change(taskId, (tx) => answerTask(tx, taskId, { answer, reason, seenStatus: "waiting" }));
}

/** "Mark done" (AC-1.6), from the status the person saw. */
export async function markDoneAction(
  taskId: string,
  seenStatus: string,
): Promise<TaskActionResult> {
  return change(taskId, (tx) => markDone(tx, taskId, { seenStatus }));
}

/** "Not done after all" (AC-1.7). */
export async function undoDoneAction(taskId: string): Promise<TaskActionResult> {
  return change(taskId, (tx) => undoDone(tx, taskId));
}

/** "Cancel task" (AC-1.8), from the status the person saw. */
export async function cancelTaskAction(
  taskId: string,
  seenStatus: string,
): Promise<TaskActionResult> {
  return change(taskId, (tx) => cancelTask(tx, taskId, { seenStatus }));
}

/**
 * "Delete" (AC-1.10); the page offers "Undo", which calls restoreTaskAction.
 * An occurrence of a repeating task says "Just this one" or "From now on"
 * (AC-9.7); the module checks it.
 */
export async function deleteTaskAction(
  taskId: string,
  scope?: "one" | "later",
): Promise<TaskActionResult> {
  return change(taskId, (tx) => deleteTask(tx, taskId, scope));
}

/** Brings a deleted task back unchanged (AC-1.10): "Undo", or "Deleted" in Tasks. */
export async function restoreTaskAction(taskId: string): Promise<TaskActionResult> {
  return change(taskId, (tx) => restoreTask(tx, taskId));
}

/** Adds a comment by the person to the task (AC-7.1). */
export async function addCommentAction(taskId: string, body: string): Promise<TaskActionResult> {
  return change(taskId, async (tx) => {
    await addComment(tx, taskId, { body });
  });
}

/** Changes the person's own comment, marked "edited" (AC-7.2). */
export async function updateCommentAction(
  taskId: string,
  commentId: string,
  body: string,
): Promise<TaskActionResult> {
  return change(taskId, (tx) => updateComment(tx, commentId, { body }));
}

/** Deletes the person's own comment (AC-7.2). */
export async function deleteCommentAction(
  taskId: string,
  commentId: string,
): Promise<TaskActionResult> {
  return change(taskId, (tx) => deleteComment(tx, commentId));
}

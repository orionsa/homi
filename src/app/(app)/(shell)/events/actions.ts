"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { safeNext } from "@/lib/safe-next";
import { createEvent, deleteEvent, restoreEvent, updateEvent, updateTask } from "@/modules/tasks";

import {
  afterTasksChange,
  taskErrorOf,
  tasksAction,
  type TaskFormError,
} from "../tasks/tasks-server";

/**
 * The event screens' actions (spec 007, T012; contracts/routes.md
 * `/events/…`). Each checks the release switch and the session, then calls
 * the tasks module, which owns events, in one user transaction; the module
 * checks everything again. Refusals come back as translation keys.
 */

export type EventFormState =
  { error: TaskFormError } | { done: "added" | "saved"; to: string } | null;

export type EventActionResult = { error: TaskFormError } | null;

/** A text field as sent; missing means "". */
function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** The event as the form sent it (EventForm): its kind's dates and times, and the rest. */
function eventFrom(formData: FormData) {
  const common = {
    title: text(formData, "title"),
    location: text(formData, "location"),
    note: text(formData, "note"),
    participants: formData.getAll("participants").map(String),
    guests: formData.getAll("guests").map(String),
    // Spec 008 (AC-4.3): sent once notifications are released; the module checks it.
    ...(text(formData, "reminder") ? { reminder: text(formData, "reminder") } : {}),
  };
  const kind = text(formData, "kind");
  if (kind === "days") {
    return {
      ...common,
      kind: "days" as const,
      startOn: text(formData, "startOn"),
      endOn: text(formData, "endOn"),
    };
  }
  if (kind === "all_day")
    return { ...common, kind: "all_day" as const, date: text(formData, "allDayDate") };
  return {
    ...common,
    kind: "slot" as const,
    date: text(formData, "date"),
    startTime: text(formData, "startTime"),
    endTime: text(formData, "endTime"),
  };
}

/** Adds an event (AC-6.1, AC-6.2) or saves one (AC-6.6); then back where the person came from. */
export async function saveEventAction(
  _previous: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const eventId = text(formData, "eventId") || undefined;
  const user = await tasksAction(eventId ? `/events/${eventId}/edit` : "/events/new");
  const event = eventFrom(formData);
  let id = eventId;
  try {
    await withUserTransaction(user, async (tx) => {
      if (eventId) await updateEvent(tx, eventId, event);
      else id = await createEvent(tx, event);
    });
  } catch (error) {
    return { error: taskErrorOf(error) };
  }
  await afterTasksChange();
  // A new event opens on its own page, where its tasks are added.
  const to = eventId ? safeNext(formData.get("back"), `/events/${eventId}`) : `/events/${id}`;
  return { done: eventId ? "saved" : "added", to };
}

/** Runs one change in a user transaction; a refusal comes back to the screen. */
async function change(
  path: string,
  step: Parameters<typeof withUserTransaction<void>>[1],
): Promise<EventActionResult> {
  const user = await tasksAction(path);
  try {
    await withUserTransaction(user, step);
  } catch (error) {
    return { error: taskErrorOf(error) };
  }
  await afterTasksChange();
  return null;
}

/** "Delete event" (AC-6.6); the page offers "Undo", which calls restoreEventAction. */
export async function deleteEventAction(eventId: string): Promise<EventActionResult> {
  return change(`/events/${eventId}`, (tx) => deleteEvent(tx, eventId));
}

/** Brings a deleted event back (AC-6.6): "Undo", or "Deleted events". */
export async function restoreEventAction(eventId: string): Promise<EventActionResult> {
  return change(`/events/${eventId}`, (tx) => restoreEvent(tx, eventId));
}

/** "Link a task" (AC-6.4): only the task's event changes. */
export async function linkTaskAction(eventId: string, taskId: string): Promise<EventActionResult> {
  return change(`/events/${eventId}`, (tx) =>
    // Linking an occurrence of a repeating task links only it (AC-6.4, AC-9.6).
    updateTask(tx, taskId, { eventId }, "one"),
  );
}

/**
 * "Remove from the event" (AC-6.4): only the task's event changes, and only
 * if the task is still in this event (else `changed`).
 */
export async function unlinkTaskAction(
  eventId: string,
  taskId: string,
): Promise<EventActionResult> {
  return change(`/events/${eventId}`, (tx) =>
    updateTask(tx, taskId, { eventId: null, seenEventId: eventId }, "one"),
  );
}

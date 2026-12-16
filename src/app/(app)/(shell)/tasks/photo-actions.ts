"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { addPhoto, removePhoto, restorePhoto } from "@/modules/tasks";

import type { TaskActionResult } from "./actions";
import { revalidateTasks, taskErrorOf, tasksAction } from "./tasks-server";

/**
 * Photos on a task's or an event's page (spec 007, AC-7.3, AC-7.4). The
 * picture was shrunk on the phone (Photos.tsx); the tasks module checks it
 * again, stores it with the person's own session and writes its row.
 */

/** Where the photos are: a task's page or an event's page. */
export type PhotoOwner = { taskId: string } | { eventId: string };

const pageOf = (owner: PhotoOwner) =>
  "taskId" in owner ? `/tasks/${owner.taskId}` : `/events/${owner.eventId}`;

async function change(
  owner: PhotoOwner,
  step: Parameters<typeof withUserTransaction<unknown>>[1],
): Promise<TaskActionResult> {
  const user = await tasksAction(pageOf(owner));
  try {
    await withUserTransaction(user, step);
  } catch (error) {
    return { error: taskErrorOf(error) };
  }
  revalidateTasks();
  return null;
}

/** Adds the photo the form sent, under "photo", to the task or event. */
export async function addPhotoAction(
  owner: PhotoOwner,
  formData: FormData,
): Promise<TaskActionResult> {
  return change(owner, (tx) => addPhoto(tx, owner, formData.get("photo")));
}

/** Removes a photo; the page offers "Undo", which calls restorePhotoAction. */
export async function removePhotoAction(
  owner: PhotoOwner,
  photoId: string,
): Promise<TaskActionResult> {
  return change(owner, (tx) => removePhoto(tx, photoId));
}

/** Brings a removed photo back ("Undo"). */
export async function restorePhotoAction(
  owner: PhotoOwner,
  photoId: string,
): Promise<TaskActionResult> {
  return change(owner, (tx) => restorePhoto(tx, photoId));
}

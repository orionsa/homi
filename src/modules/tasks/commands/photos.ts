import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import { attachmentPhotoPath, type PhotoType } from "@/lib/photos/paths";
import { photoFileSchema, uploadPhoto } from "@/lib/photos/storage";

import { requireMember } from "../current";
import { refusalsAsTaskErrors, TaskError } from "../errors";
import { idSchema } from "../schemas";
import { lockEvent } from "./event-store";
import { lockTask } from "./task-store";

/**
 * Photos on a task or an event (spec 007, AC-7.3, AC-7.4; research R8).
 *
 * The picture arrives already shrunk on the phone (1600 px, under 300 KB).
 * It's stored in the `photos` bucket with the person's own session, so the
 * bucket's rules (migration 0018) check the house and the task or event
 * again, then its row is written. At most 10 photos that aren't removed on
 * one task or event: checked here first for a friendly message, and by the
 * database's trigger. Removing is a soft delete with "Undo"; the file stays.
 */

/** At most this many photos on one task or event (AC-7.3). */
export const MAX_PHOTOS = 10;

/** Who the photo is on: a task or an event of the caller's house. */
const photoOwnerSchema = z.union([
  z.object({ taskId: idSchema }).strict(),
  z.object({ eventId: idSchema }).strict(),
]);

/** Where the file goes. Tests pass a Storage client signed in as the member. */
export type PhotoStorage = Pick<SupabaseClient, "storage">;

/** Adds a photo to a task or an event; returns the new photo's id. */
export async function addPhoto(
  tx: Transaction,
  owner: unknown,
  file: unknown,
  storage?: PhotoStorage,
): Promise<string> {
  const { house } = await requireMember(tx);
  const on = photoOwnerSchema.parse(owner);
  const photo = photoFileSchema.parse(file);

  // Locked, so two photos added at the same moment are counted one after the other.
  if ("taskId" in on) await lockTask(tx, house.id, on.taskId);
  else await lockEvent(tx, house.id, on.eventId);
  if ((await countPhotos(tx, on)) >= MAX_PHOTOS) throw new TaskError("too-many-photos");

  const path = attachmentPhotoPath(house.id, on, photo.type as PhotoType, randomUUID());
  await uploadPhoto(path, photo, storage);

  return refusalsAsTaskErrors(async () => {
    if ("taskId" in on) {
      const row = await tx
        .insertInto("tasks.task_photos")
        .values({ house_id: house.id, task_id: on.taskId, path, size: photo.size })
        .returning("id")
        .executeTakeFirstOrThrow();
      return row.id;
    }
    const row = await tx
      .insertInto("tasks.event_photos")
      .values({ house_id: house.id, event_id: on.eventId, path, size: photo.size })
      .returning("id")
      .executeTakeFirstOrThrow();
    return row.id;
  });
}

/** Removes a photo from its task or event (AC-7.4): hidden, with "Undo". */
export async function removePhoto(tx: Transaction, id: string): Promise<void> {
  const photo = await findPhoto(tx, id, { deleted: false });
  await tx
    .updateTable(photo.table)
    .set({ deleted_at: sql`now()` })
    .where("id", "=", photo.id)
    .execute();
}

/** Brings a removed photo back ("Undo", AC-7.4), unless its task or event already has 10. */
export async function restorePhoto(tx: Transaction, id: string): Promise<void> {
  const photo = await findPhoto(tx, id, { deleted: true });
  if ((await countPhotos(tx, photo.owner)) >= MAX_PHOTOS) throw new TaskError("too-many-photos");
  await refusalsAsTaskErrors(() =>
    tx.updateTable(photo.table).set({ deleted_at: null }).where("id", "=", photo.id).execute(),
  );
}

type Owner = { taskId: string } | { eventId: string };

async function countPhotos(tx: Transaction, owner: Owner): Promise<number> {
  const row =
    "taskId" in owner
      ? await tx
          .selectFrom("tasks.task_photos")
          .select((eb) => eb.fn.countAll<string>().as("count"))
          .where("task_id", "=", owner.taskId)
          .where("deleted_at", "is", null)
          .executeTakeFirstOrThrow()
      : await tx
          .selectFrom("tasks.event_photos")
          .select((eb) => eb.fn.countAll<string>().as("count"))
          .where("event_id", "=", owner.eventId)
          .where("deleted_at", "is", null)
          .executeTakeFirstOrThrow();
  return Number(row.count);
}

/**
 * One of the house's photos, removed or not as asked, on a task or event
 * that isn't deleted (which is then locked); `not-found` otherwise.
 */
async function findPhoto(
  tx: Transaction,
  id: string,
  { deleted }: { deleted: boolean },
): Promise<{ id: string; table: "tasks.task_photos" | "tasks.event_photos"; owner: Owner }> {
  const { house } = await requireMember(tx);
  const photoId = idSchema.parse(id);
  const onTask = await tx
    .selectFrom("tasks.task_photos")
    .select(["id", "task_id", "deleted_at"])
    .where("id", "=", photoId)
    .where("house_id", "=", house.id)
    .executeTakeFirst();
  if (onTask) {
    if ((onTask.deleted_at !== null) !== deleted) throw new TaskError("not-found");
    await lockTask(tx, house.id, onTask.task_id);
    return { id: onTask.id, table: "tasks.task_photos", owner: { taskId: onTask.task_id } };
  }
  const onEvent = await tx
    .selectFrom("tasks.event_photos")
    .select(["id", "event_id", "deleted_at"])
    .where("id", "=", photoId)
    .where("house_id", "=", house.id)
    .executeTakeFirst();
  if (!onEvent || (onEvent.deleted_at !== null) !== deleted) throw new TaskError("not-found");
  await lockEvent(tx, house.id, onEvent.event_id);
  return { id: onEvent.id, table: "tasks.event_photos", owner: { eventId: onEvent.event_id } };
}

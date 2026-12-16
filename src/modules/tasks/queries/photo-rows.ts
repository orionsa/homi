import type { Transaction } from "@/lib/db/transaction";

import { asDate } from "./task-rows";

/** A photo on a task or an event (AC-7.3), oldest first. */
export type TaskPhoto = {
  id: string;
  /** Its path in the `photos` bucket; the app serves it at `/photos/<path>`. */
  path: string;
  createdAt: Date;
};

/** The photos on one task or event that aren't removed, oldest first. */
export async function photosOf(
  tx: Transaction,
  houseId: string,
  owner: { taskId: string } | { eventId: string },
): Promise<TaskPhoto[]> {
  const rows =
    "taskId" in owner
      ? await tx
          .selectFrom("tasks.task_photos")
          .select(["id", "path", "created_at"])
          .where("task_id", "=", owner.taskId)
          .where("house_id", "=", houseId)
          .where("deleted_at", "is", null)
          .orderBy("created_at")
          .orderBy("id")
          .execute()
      : await tx
          .selectFrom("tasks.event_photos")
          .select(["id", "path", "created_at"])
          .where("event_id", "=", owner.eventId)
          .where("house_id", "=", houseId)
          .where("deleted_at", "is", null)
          .orderBy("created_at")
          .orderBy("id")
          .execute();
  return rows.map((row) => ({ id: row.id, path: row.path, createdAt: asDate(row.created_at) }));
}

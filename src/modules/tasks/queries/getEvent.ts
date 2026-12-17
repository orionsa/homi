import type { Reminder } from "../rules/remind-at";
import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { TaskError } from "../errors";
import { idSchema } from "../schemas";
import { photosOf, type TaskPhoto } from "./photo-rows";
import { selectEventColumns, toEventSummaries, type EventSummary } from "./event-rows";
import { selectTaskColumns, toSummaries, type TaskSummary } from "./task-rows";

/** One event with everything its page shows (contracts/routes.md `/events/[id]`). */
export type EventDetail = EventSummary & {
  note: string | null;
  /** Spec 008 (AC-4.3): when the adults taking part are reminded. */
  reminder: Reminder;
  /** Its tasks, with their status and assignee (AC-6.3), in the lists' order. */
  tasks: TaskSummary[];
  /** Its photos, oldest first (AC-7.3). */
  photos: TaskPhoto[];
};

/** One of the house's events, not deleted; `not-found` otherwise. */
export async function getEvent(tx: Transaction, id: string): Promise<EventDetail> {
  const { house } = await requireMember(tx);
  const eventId = idSchema.parse(id);
  const row = await selectEventColumns(tx.selectFrom("tasks.events"))
    .select(["tasks.events.note", "tasks.events.reminder"])
    .where("tasks.events.id", "=", eventId)
    .where("tasks.events.house_id", "=", house.id)
    .where("tasks.events.deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) throw new TaskError("not-found");
  const [summary] = await toEventSummaries(tx, [row]);
  const taskRows = await selectTaskColumns(tx.selectFrom("tasks.tasks"))
    .where("tasks.tasks.house_id", "=", house.id)
    .where("tasks.tasks.event_id", "=", eventId)
    .where("tasks.tasks.deleted_at", "is", null)
    .orderBy("tasks.tasks.created_at")
    .orderBy("tasks.tasks.id")
    .execute();
  return {
    ...summary!,
    note: row.note,
    reminder: row.reminder as Reminder,
    tasks: await toSummaries(tx, house.timeZone, taskRows),
    photos: await photosOf(tx, house.id, { eventId }),
  };
}

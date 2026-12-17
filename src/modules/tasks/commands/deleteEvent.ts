import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { withdrawReminders } from "../notify";
import { idSchema } from "../schemas";
import { lockEvent } from "./event-store";

/**
 * Deletes an event (spec 007, AC-6.6): a soft delete, so it can be restored
 * from "Deleted". Its linked tasks stay in Tasks, without the event's name
 * while it's deleted.
 */
export async function deleteEvent(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const eventId = idSchema.parse(id);
  await lockEvent(tx, house.id, eventId);
  await tx
    .updateTable("tasks.events")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", eventId)
    .execute();
  // Spec 008 (AC-4.7): a reminder of it still waiting to go no longer applies.
  await withdrawReminders(tx, { type: "event", ids: [eventId] });
}

/** Brings a deleted event back, its tasks showing its name again (spec 007, AC-6.6). */
export async function restoreEvent(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const eventId = idSchema.parse(id);
  await lockEvent(tx, house.id, eventId, { deleted: true });
  await tx
    .updateTable("tasks.events")
    .set({ deleted_at: null })
    .where("id", "=", eventId)
    .execute();
}

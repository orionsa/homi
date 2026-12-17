import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsTaskErrors } from "../errors";
import { assertActiveMembers } from "../members";
import { eventInputSchema, idSchema } from "../schemas";
import { refreshEventReminder } from "../reminders";
import { eventColumns, lockEvent, writeParticipants } from "./event-store";

/**
 * Saves an event as the form has it (spec 007, AC-6.6): any adult may edit
 * it, every field is replaced, and the participants' list with it (AC-6.2).
 * A former member who was taking part may stay; only newly named members
 * are checked. The later save wins (research R3).
 */
export async function updateEvent(tx: Transaction, id: string, input: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const eventId = idSchema.parse(id);
  const event = eventInputSchema.parse(input);
  await lockEvent(tx, house.id, eventId);
  const participants = event.participants ?? [];
  const current = await tx
    .selectFrom("tasks.event_participants")
    .select("member_id")
    .where("event_id", "=", eventId)
    .where("deleted_at", "is", null)
    .where("member_id", "is not", null)
    .execute();
  const already = new Set(current.map((row) => row.member_id));
  await assertActiveMembers(
    tx,
    house.id,
    participants.filter((memberId) => !already.has(memberId)),
  );
  const columns = eventColumns(event, house.timeZone);
  await refusalsAsTaskErrors(async () => {
    await tx
      .updateTable("tasks.events")
      .set({ ...columns, ...(event.reminder !== undefined ? { reminder: event.reminder } : {}) })
      .where("id", "=", eventId)
      .execute();
    // Spec 008 (AC-4.7): the reminder follows the date, time and choice.
    await refreshEventReminder(tx, house.timeZone, eventId);
    await writeParticipants(tx, house.id, eventId, participants, event.guests ?? []);
  });
}

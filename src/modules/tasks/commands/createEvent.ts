import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsTaskErrors } from "../errors";
import { assertActiveMembers } from "../members";
import { eventInputSchema } from "../schemas";
import { houseDefaultsOf, refreshEventReminder } from "../reminders";
import { eventColumns, writeParticipants } from "./event-store";

/**
 * Adds an event (spec 007, AC-6.1, AC-6.2; contracts/tasks-module.md): a
 * time slot, all day or a range of days, with its place, note, members
 * taking part (kids included) and guests by name. An event has no owner and
 * no status (AC-6.7); who added it is only in the audit columns.
 *
 * @returns the new event's id
 */
export async function createEvent(tx: Transaction, input: unknown): Promise<string> {
  const { house } = await requireMember(tx);
  const event = eventInputSchema.parse(input);
  const participants = event.participants ?? [];
  await assertActiveMembers(tx, house.id, participants);
  const columns = eventColumns(event, house.timeZone);
  // Spec 008 (AC-4.3, AC-4.5): its reminder, the house's default unless chosen.
  const reminder = event.reminder ?? (await houseDefaultsOf(tx, house.id)).eventReminder;
  return refusalsAsTaskErrors(async () => {
    const { id } = await tx
      .insertInto("tasks.events")
      .values({ house_id: house.id, ...columns, reminder })
      .returning("id")
      .executeTakeFirstOrThrow();
    await refreshEventReminder(tx, house.timeZone, id);
    await writeParticipants(tx, house.id, id, participants, event.guests ?? []);
    return id;
  });
}

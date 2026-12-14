import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { TaskError } from "../errors";
import type { eventInputSchema } from "../schemas";
import { appointmentTimes } from "./appointment-times";

type EventInput = ReturnType<typeof eventInputSchema.parse>;

/**
 * Locks one of the house's events for a change (research R3), deleted or
 * not as asked; `not-found` otherwise.
 */
export async function lockEvent(
  tx: Transaction,
  houseId: string,
  id: string,
  options: { deleted?: boolean } = {},
): Promise<void> {
  const row = await tx
    .selectFrom("tasks.events")
    .select(["id", "deleted_at"])
    .where("id", "=", id)
    .where("house_id", "=", houseId)
    .forUpdate()
    .executeTakeFirst();
  if (!row || (row.deleted_at !== null) !== (options.deleted ?? false)) {
    throw new TaskError("not-found");
  }
}

/** A task can be linked only to one of the house's events that isn't deleted (AC-6.3, AC-6.4). */
export async function assertLiveEvent(
  tx: Transaction,
  houseId: string,
  eventId: string,
): Promise<void> {
  const row = await tx
    .selectFrom("tasks.events")
    .select("id")
    .where("id", "=", eventId)
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) throw new TaskError("not-found");
}

/**
 * The event's columns from what the form sent (AC-6.1; data-model.md
 * `tasks.events`): a slot's start and end in UTC from the house's clocks
 * (the end after the start, on the same day), one date for all day, or a
 * first and last day, the last after the first (`bad-times` otherwise).
 */
export function eventColumns(event: EventInput, timeZone: string) {
  const common = {
    title: event.title,
    kind: event.kind,
    location: event.location ?? null,
    note: event.note ?? null,
  };
  switch (event.kind) {
    case "slot":
      return {
        ...common,
        ...appointmentTimes(event.date, event.startTime, event.endTime, timeZone),
        start_on: null,
        end_on: null,
      };
    case "all_day":
      return { ...common, starts_at: null, ends_at: null, start_on: event.date, end_on: null };
    case "days":
      if (event.endOn <= event.startOn) throw new TaskError("bad-times");
      return {
        ...common,
        starts_at: null,
        ends_at: null,
        start_on: event.startOn,
        end_on: event.endOn,
      };
  }
}

/**
 * Sets who takes part (AC-6.2): the old list is soft-deleted (kept for the
 * audit log) and the new one written, members then guests.
 */
export async function writeParticipants(
  tx: Transaction,
  houseId: string,
  eventId: string,
  members: readonly string[],
  guests: readonly string[],
): Promise<void> {
  await tx
    .updateTable("tasks.event_participants")
    .set({ deleted_at: sql`now()` })
    .where("event_id", "=", eventId)
    .where("deleted_at", "is", null)
    .execute();
  const rows = [
    ...members.map((member_id) => ({ house_id: houseId, event_id: eventId, member_id })),
    ...guests.map((guest_name) => ({ house_id: houseId, event_id: eventId, guest_name })),
  ];
  if (rows.length > 0) await tx.insertInto("tasks.event_participants").values(rows).execute();
}

import { sql, type SelectQueryBuilder } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import type { DB } from "@/lib/db/types";
import type { Day } from "@/lib/months";

import type { EventKind } from "../schemas";
import { asDate, peopleOf, type TaskPerson } from "./task-rows";

/** Someone taking part in an event (AC-6.2): a member, kids included, or a guest by name. */
export type EventParticipant =
  { kind: "member"; person: TaskPerson } | { kind: "guest"; name: string };

/**
 * One event in a list (AC-6.1, AC-6.5). It has no owner and no status
 * (AC-6.7): nothing here says who it belongs to or marks it done.
 */
export type EventSummary = {
  id: string;
  title: string;
  kind: EventKind;
  /** A time slot's start and end. */
  startsAt: Date | null;
  endsAt: Date | null;
  /** All day: `startOn`; a range of days: `startOn` to `endOn`. */
  startOn: Day | null;
  endOn: Day | null;
  location: string | null;
  participants: EventParticipant[];
};

type EventQuery = SelectQueryBuilder<DB, "tasks.events", object>;

/** The columns every event row reads. */
export function selectEventColumns(query: EventQuery) {
  return query.select([
    "tasks.events.id",
    "tasks.events.title",
    "tasks.events.kind",
    "tasks.events.starts_at",
    "tasks.events.ends_at",
    sql<string | null>`tasks.events.start_on::text`.as("start_on"),
    sql<string | null>`tasks.events.end_on::text`.as("end_on"),
    "tasks.events.location",
  ]);
}

type EventColumns = {
  id: string;
  title: string;
  kind: string;
  starts_at: Date | string | null;
  ends_at: Date | string | null;
  start_on: string | null;
  end_on: string | null;
  location: string | null;
};

/**
 * The event's first moment, for the order of the list: a slot's start, or
 * the first day's start in the house's time zone.
 */
export const eventStart = (timeZone: string) =>
  sql`coalesce(tasks.events.starts_at, tasks.events.start_on::timestamp at time zone ${timeZone})`;

/** The event's last day in the house's time zone (AC-6.5: upcoming until it has ended). */
export const eventLastDay = (timeZone: string) =>
  sql`coalesce(tasks.events.end_on, tasks.events.start_on, (tasks.events.starts_at at time zone ${timeZone})::date)`;

/** Turns rows into list rows, with who takes part: members by name, then guests by name. */
export async function toEventSummaries(
  tx: Transaction,
  rows: readonly EventColumns[],
): Promise<EventSummary[]> {
  const ids = rows.map((row) => row.id);
  const participantRows =
    ids.length === 0
      ? []
      : await tx
          .selectFrom("tasks.event_participants")
          .select(["event_id", "member_id", "guest_name"])
          .where("event_id", "in", ids)
          .where("deleted_at", "is", null)
          .orderBy("guest_name")
          .orderBy("id")
          .execute();
  const person = await peopleOf(
    tx,
    participantRows.map((row) => row.member_id),
  );
  const byEvent = new Map<string, EventParticipant[]>();
  for (const row of participantRows) {
    const who = row.member_id === null ? null : person(row.member_id);
    const participant: EventParticipant | null = who
      ? { kind: "member", person: who }
      : row.guest_name !== null
        ? { kind: "guest", name: row.guest_name }
        : null;
    if (participant) byEvent.set(row.event_id, [...(byEvent.get(row.event_id) ?? []), participant]);
  }
  const nameOf = (each: EventParticipant) =>
    each.kind === "member" ? each.person.name : each.name;
  const inOrder = (list: EventParticipant[]) =>
    [...list].sort(
      (a, b) =>
        Number(a.kind === "guest") - Number(b.kind === "guest") ||
        nameOf(a).localeCompare(nameOf(b)),
    );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    kind: row.kind as EventKind,
    startsAt: asDate(row.starts_at),
    endsAt: asDate(row.ends_at),
    startOn: row.start_on,
    endOn: row.end_on,
    location: row.location,
    participants: inOrder(byEvent.get(row.id) ?? []),
  }));
}

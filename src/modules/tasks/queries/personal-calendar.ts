import { sql } from "kysely";
import type { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import type { Day } from "@/lib/months";

import { requireMember } from "../current";
import { personalCalendarSchema } from "../schemas";
import { eventLastDay } from "./event-rows";
import { asDate } from "./task-rows";

/**
 * What belongs in the caller's own calendar outside Homi (spec 013, research
 * R3; data-model.md "Reads in tasks"): their accepted appointments and the
 * events they take part in. Where it goes from here isn't this module's concern.
 */
export type PersonalCalendarThing = {
  source: "task" | "event";
  id: string;
  title: string;
  location: string | null;
  /** When it was last saved, whatever changed. */
  savedAt: Date;
  /** Two moments, or whole days in the house's time zone, first and last included. */
  time: { startsAt: Date; endsAt: Date | null } | { firstDay: Day; lastDay: Day };
};

export type PersonalCalendarInput = z.input<typeof personalCalendarSchema>;

/**
 * One query for both reads below, so they can't disagree:
 * - appointments assigned to the caller that they accepted, done ones
 *   included if they were accepted before (AC-3.1, AC-3.2, AC-3.5); never a to-do;
 * - events with the caller among the participants (AC-3.6);
 * - that end on `from` or later in house time (AC-1.4), or whose id is in `keep`.
 */
async function whatBelongs(tx: Transaction, input: unknown) {
  const { member, house } = await requireMember(tx);
  const { from, keep } = personalCalendarSchema.parse(input);
  const zone = house.timeZone;
  const rows = sql`
    select 'task' as source, t.id, t.title, t.location, t.starts_at, t.ends_at,
      null::date as start_on, null::date as end_on, t.updated_at
    from tasks.tasks t
    where t.house_id = ${house.id} and t.deleted_at is null
      and t.type = 'appointment'
      and t.assignee_id = ${member.id}
      and (t.status = 'accepted' or (t.status = 'done' and t.status_before_done = 'accepted'))
      and ((coalesce(t.ends_at, t.starts_at) at time zone ${zone})::date >= ${from}::date
        or t.id = any(${keep}::uuid[]))
    union all
    select 'event', tasks.events.id, tasks.events.title, tasks.events.location,
      tasks.events.starts_at, tasks.events.ends_at,
      tasks.events.start_on, coalesce(tasks.events.end_on, tasks.events.start_on),
      tasks.events.updated_at
    from tasks.events
    where tasks.events.house_id = ${house.id} and tasks.events.deleted_at is null
      and exists (
        select 1 from tasks.event_participants p
        where p.event_id = tasks.events.id and p.member_id = ${member.id} and p.deleted_at is null)
      and (${eventLastDay(zone)} >= ${from}::date or tasks.events.id = any(${keep}::uuid[]))`;
  return { rows, zone };
}

/** Everything that belongs in the caller's calendar, in full. */
export async function listForPersonalCalendar(
  tx: Transaction,
  input: PersonalCalendarInput,
): Promise<PersonalCalendarThing[]> {
  const { rows } = await whatBelongs(tx, input);
  const found = await sql<{
    source: "task" | "event";
    id: string;
    title: string;
    location: string | null;
    starts_at: Date | string | null;
    ends_at: Date | string | null;
    first_day: Day | null;
    last_day: Day | null;
    updated_at: Date | string;
  }>`
    select source, id, title, location, starts_at, ends_at,
      start_on::text as first_day, end_on::text as last_day, updated_at
    from (${rows}) belongs
    order by source, id`.execute(tx);
  return found.rows.map((row) => ({
    source: row.source,
    id: row.id,
    title: row.title,
    location: row.location,
    savedAt: asDate(row.updated_at)!,
    time:
      row.first_day !== null
        ? { firstDay: row.first_day, lastDay: row.last_day! }
        : { startsAt: asDate(row.starts_at)!, endsAt: asDate(row.ends_at) },
  }));
}

/**
 * One short value that changes whenever that list does, or the house's time
 * zone. Worked out in the database, so finding that nothing changed reads
 * nothing else (research R3).
 */
export async function personalCalendarFingerprint(
  tx: Transaction,
  input: PersonalCalendarInput,
): Promise<string> {
  const { rows, zone } = await whatBelongs(tx, input);
  // Moments as numbers: as text they'd depend on the connection's own settings.
  const found = await sql<{ fingerprint: string }>`
    select encode(sha256(convert_to(
      ${zone}::text || coalesce(string_agg(jsonb_build_array(
        source, id, title, location,
        extract(epoch from starts_at), extract(epoch from ends_at),
        start_on - date '2000-01-01', end_on - date '2000-01-01',
        extract(epoch from updated_at)
      )::text, ',' order by source, id), ''), 'UTF8')), 'hex') as fingerprint
    from (${rows}) belongs`.execute(tx);
  return found.rows[0]!.fingerprint;
}

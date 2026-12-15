import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import type { Day } from "@/lib/months";

import { requireMember } from "../current";
import { addDays } from "../rules/calendar-layout";
import { calendarRangeSchema } from "../schemas";
import { localDayAndTime, zonedMoment, type Time } from "../times";
import { asDate, peopleOf } from "./task-rows";

/**
 * One thing on the calendar (spec 007, research R7): a task or an event,
 * with what the calendar layout rule needs (`kind`, `startDay`, `endDay`,
 * `startTime`) and what the page draws.
 */
export type CalendarThing = {
  id: string;
  /** What it opens when tapped (AC-5.5): `/tasks/<id>` or `/events/<id>`. */
  source: "task" | "event";
  /**
   * - `bar`: an all-day or multi-day event, across its days (AC-5.4);
   * - `todo`: a to-do on its due date, apart from timed things (AC-5.3);
   * - `timed`: an appointment or a timed event, at its time (AC-5.2, AC-5.4).
   */
  kind: "bar" | "todo" | "timed";
  title: string;
  /** Its day in the house's time zone; a bar's first day. */
  startDay: Day;
  /** A bar's last day. */
  endDay?: Day;
  /** When it starts and ends on the house's clocks, "16:00", for timed things. */
  startTime?: Time;
  endTime?: Time;
  /** The assignee's member colour; null is neutral (no assignee, or an event). */
  color: number | null;
  /** A task no one has: shown neutral with "Open" (AC-5.2). */
  open: boolean;
  /** A done task: shown faded (AC-5.2). */
  done: boolean;
};

/**
 * What the calendar shows from `from` to `to`, both included, in the house's
 * time zone (spec 007, AC-5.2–5.4; contracts/tasks-module.md):
 *
 * - to-dos due on those days and appointments starting on them, not
 *   Cancelled, each in its assignee's colour, or neutral and "Open" when no
 *   one has it; Done ones are marked to be faded;
 * - events: a time slot starting on those days, or all-day and multi-day
 *   events touching any of them.
 *
 * Deleted tasks and events are left out, as are to-dos with no due date. At
 * most 42 days at a time (a month's grid). Later repeating dates come with
 * repeating tasks (T020).
 */
export async function getCalendar(
  tx: Transaction,
  fromInput: unknown,
  toInput: unknown,
): Promise<CalendarThing[]> {
  const { house } = await requireMember(tx);
  const { from, to } = calendarRangeSchema.parse({ from: fromInput, to: toInput });
  const zone = house.timeZone;
  // The range as moments: from the first day's midnight to the midnight after the last.
  const firstMoment = zonedMoment(from, "00:00", zone);
  const afterMoment = zonedMoment(addDays(to, 1), "00:00", zone);

  const taskRows = await tx
    .selectFrom("tasks.tasks")
    .select([
      "id",
      "type",
      "title",
      "status",
      sql<string | null>`due_on::text`.as("due_on"),
      "starts_at",
      "ends_at",
      "assignee_id",
    ])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .where("status", "!=", "cancelled")
    .where((eb) =>
      eb.or([
        eb.and([
          eb("type", "=", "todo"),
          sql<boolean>`due_on between ${from}::date and ${to}::date`,
        ]),
        eb.and([
          eb("type", "=", "appointment"),
          eb("starts_at", ">=", firstMoment),
          eb("starts_at", "<", afterMoment),
        ]),
      ]),
    )
    .execute();

  const eventRows = await tx
    .selectFrom("tasks.events")
    .select([
      "id",
      "title",
      "kind",
      "starts_at",
      "ends_at",
      sql<string | null>`start_on::text`.as("start_on"),
      sql<string | null>`end_on::text`.as("end_on"),
    ])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .where((eb) =>
      eb.or([
        eb.and([
          eb("kind", "=", "slot"),
          eb("starts_at", ">=", firstMoment),
          eb("starts_at", "<", afterMoment),
        ]),
        eb.and([
          eb("kind", "in", ["all_day", "days"]),
          sql<boolean>`start_on <= ${to}::date`,
          sql<boolean>`coalesce(end_on, start_on) >= ${from}::date`,
        ]),
      ]),
    )
    .execute();

  const person = await peopleOf(
    tx,
    taskRows.map((row) => row.assignee_id),
  );
  const timesOf = (startsAt: Date | string, endsAt: Date | string | null) => {
    const start = localDayAndTime(asDate(startsAt), zone);
    const end = endsAt === null ? null : localDayAndTime(asDate(endsAt), zone).time;
    return { startDay: start.day, startTime: start.time, ...(end ? { endTime: end } : {}) };
  };

  const tasks = taskRows.flatMap((row): CalendarThing[] => {
    const color = person(row.assignee_id)?.color ?? null;
    const common = {
      id: row.id,
      source: "task" as const,
      title: row.title,
      color,
      open: row.assignee_id === null,
      done: row.status === "done",
    };
    if (row.type === "todo") {
      return row.due_on === null ? [] : [{ ...common, kind: "todo", startDay: row.due_on }];
    }
    if (row.starts_at === null) return [];
    return [{ ...common, kind: "timed", ...timesOf(row.starts_at, row.ends_at) }];
  });

  const events = eventRows.flatMap((row): CalendarThing[] => {
    const common = {
      id: row.id,
      source: "event" as const,
      title: row.title,
      color: null,
      open: false,
      done: false,
    };
    if (row.kind === "slot") {
      if (row.starts_at === null) return [];
      return [{ ...common, kind: "timed", ...timesOf(row.starts_at, row.ends_at) }];
    }
    if (row.start_on === null) return [];
    return [{ ...common, kind: "bar", startDay: row.start_on, endDay: row.end_on ?? row.start_on }];
  });

  return [...tasks, ...events].sort(
    (a, b) =>
      a.startDay.localeCompare(b.startDay) ||
      (a.startTime ?? "").localeCompare(b.startTime ?? "") ||
      a.id.localeCompare(b.id),
  );
}

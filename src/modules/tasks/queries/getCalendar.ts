import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn, type Day } from "@/lib/months";

import { requireMember } from "../current";
import { addDays } from "../rules/calendar-layout";
import { occurrenceDates, rotationAssignee } from "../rules/occurrences";
import { readSeries, rotationOf, ruleOf } from "../series";
import { calendarRangeSchema, type RenewalKind } from "../schemas";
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
  /** The task or event it opens (AC-5.5): its own id, or for a later repeating date, see `repeating`. */
  opensId: string;
  /**
   * A later date of a repeating task, beyond the occurrences made so far
   * (research R5; plan, flagged point 1): shown faded and marked as
   * repeating; it opens the series' next real occurrence, which shows the rule.
   */
  repeating: boolean;
  /** A document's renewal task (spec 010): the words before its title. Left out otherwise. */
  renewalKind?: RenewalKind;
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
 * - repeating tasks' later dates, beyond the occurrences made so far (60
 *   days ahead), worked out from their rule (`repeating`), in the colour of
 *   whoever's turn it will be. They aren't tasks yet: each opens the
 *   series' next real occurrence.
 *
 * Deleted tasks and events are left out, as are to-dos with no due date. At
 * most 42 days at a time (a month's grid).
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
      "renewal_kind",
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
      opensId: row.id,
      repeating: false,
      ...(row.renewal_kind ? { renewalKind: row.renewal_kind as RenewalKind } : {}),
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
      opensId: row.id,
      repeating: false,
    };
    if (row.kind === "slot") {
      if (row.starts_at === null) return [];
      return [{ ...common, kind: "timed", ...timesOf(row.starts_at, row.ends_at) }];
    }
    if (row.start_on === null) return [];
    return [{ ...common, kind: "bar", startDay: row.start_on, endDay: row.end_on ?? row.start_on }];
  });

  const later = await laterRepeatingDates(tx, house.id, from, to, zone);

  return [...tasks, ...events, ...later].sort(
    (a, b) =>
      a.startDay.localeCompare(b.startDay) ||
      (a.startTime ?? "").localeCompare(b.startTime ?? "") ||
      a.id.localeCompare(b.id),
  );
}

/**
 * The later dates of the house's repeating tasks from `from` to `to`, after
 * the last date each series has a row for (research R5). Each opens the
 * series' next occurrence from today on, or its latest one.
 */
async function laterRepeatingDates(
  tx: Transaction,
  houseId: string,
  from: Day,
  to: Day,
  timeZone: string,
): Promise<CalendarThing[]> {
  const today = todayIn(timeZone);
  const candidates = await tx
    .selectFrom("tasks.series as series")
    .select([
      "series.id",
      sql<
        string | null
      >`(select max(t.occurs_on)::text from tasks.tasks t where t.series_id = series.id)`.as(
        "last_made",
      ),
      sql<string | null>`coalesce(
        (select t.id from tasks.tasks t
          where t.series_id = series.id and t.deleted_at is null and t.occurs_on >= ${today}::date
          order by t.occurs_on limit 1),
        (select t.id from tasks.tasks t
          where t.series_id = series.id and t.deleted_at is null
          order by t.occurs_on desc limit 1))`.as("opens_id"),
    ])
    .where("series.house_id", "=", houseId)
    .where("series.deleted_at", "is", null)
    .where(sql<boolean>`series.starts_on <= ${to}::date`)
    .where(sql<boolean>`(series.ends_on is null or series.ends_on >= ${from}::date)`)
    .execute();

  const found: CalendarThing[] = [];
  const colours = new Map<string, number | null>();
  for (const candidate of candidates) {
    if (candidate.opens_id === null) continue;
    if (candidate.last_made !== null && candidate.last_made >= to) continue;
    const series = await readSeries(tx, houseId, candidate.id);
    if (!series) continue;
    const start =
      candidate.last_made !== null && addDays(candidate.last_made, 1) > from
        ? addDays(candidate.last_made, 1)
        : from;
    const dates = occurrenceDates(ruleOf(series), start, to);
    if (dates.length === 0) continue;
    const rotation = series.assignee_id ? [] : await rotationOf(tx, series.id);
    for (const { day, number } of dates) {
      const assignee = series.assignee_id ?? rotationAssignee(number, rotation);
      if (assignee !== null && !colours.has(assignee)) {
        colours.set(assignee, (await peopleOf(tx, [assignee]))(assignee)?.color ?? null);
      }
      const common = {
        id: `${series.id}:${day}`,
        source: "task" as const,
        title: series.title,
        color: assignee === null ? null : (colours.get(assignee) ?? null),
        open: assignee === null,
        done: false,
        opensId: candidate.opens_id,
        repeating: true,
      };
      found.push(
        series.type === "todo"
          ? { ...common, kind: "todo", startDay: day }
          : {
              ...common,
              kind: "timed",
              startDay: day,
              startTime: series.start_time!.slice(0, 5),
              ...(series.end_time ? { endTime: series.end_time.slice(0, 5) } : {}),
            },
      );
    }
  }
  return found;
}

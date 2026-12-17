import { sql } from "kysely";

import type { Day } from "@/lib/months";
import type { Transaction } from "@/lib/db/transaction";

import { refusalsAsTaskErrors, TaskError } from "./errors";
import { addDays } from "./rules/calendar-layout";
import { occurrenceDates, rotationAssignee } from "./rules/occurrences";
import type { Reminder } from "./rules/remind-at";
import { refreshTaskReminders } from "./reminders";
import type { RepeatRule, TaskStatus, TaskType } from "./schemas";
import { zonedMoment } from "./times";

/**
 * Making the occurrences of a repeating task (spec 007, research R5; AC-9.2,
 * AC-9.4). Each occurrence is a task row of its own, with its date in the
 * series (`occurs_on`) and its number (`occurrence_number`), so it has its
 * own status, assignee, comments and photos. They're made up to 60 days
 * ahead: when the series is saved, and by the daily `tasks-occurrences` job.
 *
 * Making them is idempotent: a date the series already has a row for, even
 * one deleted "just this one", is never made again.
 */

/** How far ahead occurrences are real rows (data-model.md, research R5). */
export const OCCURRENCES_AHEAD_DAYS = 60;

/** How far to look for a series' first date (a yearly 29 February can be years away). */
const FIRST_DATE_SEARCH_DAYS = 3_660;

/** A series row as making occurrences needs it. */
export type SeriesRow = {
  id: string;
  frequency: RepeatRule["frequency"];
  interval: number;
  weekdays: number[] | null;
  month_day: number | null;
  month_week: number | null;
  month_weekday: number | null;
  starts_on: Day;
  ends_on: Day | null;
  end_count: number | null;
  type: TaskType;
  title: string;
  description: string | null;
  location: string | null;
  /** "16:00:00" as the database gives it, or null for a to-do. */
  start_time: string | null;
  end_time: string | null;
  for_whom: string[];
  assignee_id: string | null;
  event_id: string | null;
  created_by: string | null;
  /** Spec 008 (AC-4.8): each occurrence's reminder. */
  reminder: Reminder;
};

/** The series' rule, as `occurrenceDates` reads it. */
export function ruleOf(series: SeriesRow): RepeatRule {
  return {
    frequency: series.frequency,
    interval: series.interval,
    startsOn: series.starts_on,
    ...(series.weekdays ? { weekdays: series.weekdays } : {}),
    ...(series.month_day !== null ? { monthDay: series.month_day } : {}),
    ...(series.month_week !== null ? { monthWeek: series.month_week } : {}),
    ...(series.month_weekday !== null ? { monthWeekday: series.month_weekday } : {}),
    ...(series.ends_on !== null ? { endsOn: series.ends_on } : {}),
    ...(series.end_count !== null ? { endCount: series.end_count } : {}),
  };
}

/** The first date of the rule on or after `from`, or null if it has none. */
export function firstDateFrom(rule: RepeatRule, from: Day): Day | null {
  return occurrenceDates(rule, from, addDays(from, FIRST_DATE_SEARCH_DAYS))[0]?.day ?? null;
}

/** One of the house's series that isn't deleted, or undefined. */
export async function readSeries(
  tx: Transaction,
  houseId: string,
  seriesId: string,
): Promise<SeriesRow | undefined> {
  const row = await tx
    .selectFrom("tasks.series")
    .select([
      "id",
      "frequency",
      "interval",
      "weekdays",
      "month_day",
      "month_week",
      "month_weekday",
      (eb) => eb.cast<string>("starts_on", "text").as("starts_on"),
      (eb) => eb.cast<string | null>("ends_on", "text").as("ends_on"),
      "end_count",
      "type",
      "title",
      "description",
      "location",
      (eb) => eb.cast<string | null>("start_time", "text").as("start_time"),
      (eb) => eb.cast<string | null>("end_time", "text").as("end_time"),
      "for_whom",
      "assignee_id",
      "event_id",
      "created_by",
      "reminder",
    ])
    .where("id", "=", seriesId)
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  return row
    ? {
        ...row,
        frequency: row.frequency as SeriesRow["frequency"],
        type: row.type as TaskType,
        for_whom: row.for_whom ?? [],
        reminder: row.reminder as Reminder,
      }
    : undefined;
}

/** The series' rotation: its members still in it, in their order (AC-9.4). */
export async function rotationOf(tx: Transaction, seriesId: string): Promise<string[]> {
  const rows = await tx
    .selectFrom("tasks.series_rotation")
    .select("member_id")
    .where("series_id", "=", seriesId)
    .where("deleted_at", "is", null)
    .orderBy("position")
    .execute();
  return rows.map((row) => row.member_id);
}

/** The members who have accepted the series (AC-9.3). */
async function acceptancesOf(tx: Transaction, seriesId: string): Promise<Set<string>> {
  const rows = await tx
    .selectFrom("tasks.series_acceptances")
    .select("member_id")
    .where("series_id", "=", seriesId)
    .where("deleted_at", "is", null)
    .execute();
  return new Set(rows.map((row) => row.member_id));
}

/**
 * Adds a member's acceptance of a series, if it isn't there yet, and makes
 * all their Waiting occurrences of it Accepted (AC-9.3). Deleted occurrences
 * too, so one that's restored later doesn't wait again.
 */
export async function acceptSeries(
  tx: Transaction,
  houseId: string,
  seriesId: string,
  memberId: string,
): Promise<void> {
  const accepted = await acceptancesOf(tx, seriesId);
  if (!accepted.has(memberId)) {
    await tx
      .insertInto("tasks.series_acceptances")
      .values({ house_id: houseId, series_id: seriesId, member_id: memberId })
      .execute();
  }
  await tx
    .updateTable("tasks.tasks")
    .set({ status: "accepted" })
    .where("house_id", "=", houseId)
    .where("series_id", "=", seriesId)
    .where("assignee_id", "=", memberId)
    .where("status", "=", "waiting")
    .execute();
}

/**
 * Makes the series' occurrences from `from` to `to` (house days, both
 * included) that don't exist yet, and returns their ids, earliest first.
 *
 * Each one's assignee is the series' assignee, or whoever's turn it is in
 * the rotation (`rotationAssignee`, among the members still in it). It's
 * Accepted if that member has accepted the series, Waiting if not, and Open
 * with no one (AC-9.4).
 */
export async function makeOccurrences(
  tx: Transaction,
  houseId: string,
  timeZone: string,
  series: SeriesRow,
  from: Day,
  to: Day,
): Promise<string[]> {
  const dates = occurrenceDates(ruleOf(series), from, to);
  if (dates.length === 0) return [];

  // Every date the series already has, and those deleted "just this one"
  // (marked detached), which must stay deleted. Occurrences replaced by
  // "from now on" with new dates aren't counted: the new rule may want them.
  const existing = await tx
    .selectFrom("tasks.tasks")
    .select((eb) => eb.cast<string>("occurs_on", "text").as("occurs_on"))
    .where("series_id", "=", series.id)
    .where(sql<boolean>`occurs_on between ${from}::date and ${to}::date`)
    .where((eb) => eb.or([eb("deleted_at", "is", null), eb("detached", "=", true)]))
    .execute();
  const taken = new Set(existing.map((row) => row.occurs_on));
  const missing = dates.filter((date) => !taken.has(date.day));
  if (missing.length === 0) return [];

  const rotation = series.assignee_id ? [] : await rotationOf(tx, series.id);
  const accepted = await acceptancesOf(tx, series.id);

  const rows = missing.map(({ day, number }) => {
    const assignee = series.assignee_id ?? rotationAssignee(number, rotation);
    const status: TaskStatus =
      assignee === null ? "open" : accepted.has(assignee) ? "accepted" : "waiting";
    const when =
      series.type === "todo"
        ? { due_on: day }
        : {
            starts_at: zonedMoment(day, series.start_time!.slice(0, 5), timeZone),
            ends_at: series.end_time
              ? zonedMoment(day, series.end_time.slice(0, 5), timeZone)
              : null,
            location: series.location,
          };
    return {
      house_id: houseId,
      type: series.type,
      title: series.title,
      description: series.description,
      event_id: series.event_id,
      ...when,
      status,
      assignee_id: assignee,
      // Who asked: the person who made the series.
      assigned_by: assignee === null ? null : series.created_by,
      series_id: series.id,
      occurs_on: day,
      occurrence_number: number,
      reminder: series.reminder,
    };
  });

  return refusalsAsTaskErrors(async () => {
    const inserted = await tx
      .insertInto("tasks.tasks")
      .values(rows)
      // Two runs at once: the second adds nothing (the unique series and date).
      .onConflict((conflict) =>
        conflict
          .columns(["series_id", "occurs_on"])
          .where("deleted_at", "is", null)
          .where("series_id", "is not", null)
          .doNothing(),
      )
      .returning(["id", (eb) => eb.cast<string>("occurs_on", "text").as("occurs_on")])
      .execute();
    if (series.for_whom.length > 0 && inserted.length > 0) {
      await tx
        .insertInto("tasks.task_for_whom")
        .values(
          inserted.flatMap((task) =>
            series.for_whom.map((member_id) => ({
              house_id: houseId,
              task_id: task.id,
              member_id,
            })),
          ),
        )
        .execute();
    }
    // Spec 008 (AC-4.8): each one's reminder time, from the series' choice.
    await refreshTaskReminders(
      tx,
      timeZone,
      inserted.map((task) => task.id),
    );
    return inserted.sort((a, b) => a.occurs_on.localeCompare(b.occurs_on)).map((task) => task.id);
  });
}

/**
 * Splits a series at one of its occurrences, for "from now on" (research R5;
 * AC-9.6, AC-9.7). The old series ends the day before it; a new series with
 * the same rule and template starts on its date. The new series carries on
 * exactly where the old one was: its rotation starts with whoever's turn the
 * occurrence was, "after N times" counts what's left, and the acceptances
 * are copied.
 *
 * The occurrence and every later one move to the new series, renumbered,
 * exactly as they are (Done, Cancelled, changed "just this one" and deleted
 * "just this one" too), so the new series never makes a second occurrence on
 * their dates. What then changes is up to the caller. Earlier ones never
 * change.
 *
 * A series split off this one before, at a later date (and any split off
 * that one), is part of "from now on" too: it ends before it starts, its
 * Done, Cancelled and "just this one" occurrences move to the new series,
 * and the rest are replaced (hidden, as nobody deleted them), for the new
 * series to make again. The caller makes the missing dates.
 *
 * @returns the new series and the occurrences that moved, by date
 */
export async function splitSeries(
  tx: Transaction,
  houseId: string,
  occurrence: { id: string; seriesId: string; occursOn: Day; occurrenceNumber: number },
): Promise<{ series: SeriesRow; moved: MovedOccurrence[] }> {
  const old = await readSeries(tx, houseId, occurrence.seriesId);
  if (!old) throw new TaskError("not-found");
  const day = occurrence.occursOn;
  const number = occurrence.occurrenceNumber;
  const rotation = await rotationOf(tx, old.id);
  const shift = rotation.length === 0 ? 0 : number % rotation.length;
  const turns = [...rotation.slice(shift), ...rotation.slice(0, shift)];

  const { id: newId } = await tx
    .insertInto("tasks.series")
    .values({
      house_id: houseId,
      frequency: old.frequency,
      interval: old.interval,
      weekdays: old.weekdays,
      month_day: old.month_day,
      month_week: old.month_week,
      month_weekday: old.month_weekday,
      starts_on: day,
      ends_on: old.ends_on,
      end_count: old.end_count === null ? null : old.end_count - number,
      type: old.type,
      title: old.title,
      description: old.description,
      location: old.location,
      start_time: old.start_time,
      end_time: old.end_time,
      for_whom: old.for_whom,
      assignee_id: old.assignee_id,
      event_id: old.event_id,
      reminder: old.reminder,
      split_from: old.id,
    })
    .returning("id")
    .executeTakeFirstOrThrow();

  const dayBefore = addDays(day, -1);
  if (old.ends_on === null || old.ends_on > dayBefore) {
    await tx
      .updateTable("tasks.series")
      .set({ ends_on: dayBefore })
      .where("id", "=", old.id)
      .execute();
  }
  if (turns.length > 0) {
    await tx
      .insertInto("tasks.series_rotation")
      .values(
        turns.map((member_id, position) => ({
          house_id: houseId,
          series_id: newId,
          member_id,
          position,
        })),
      )
      .execute();
  }
  const accepted = await acceptancesOf(tx, old.id);
  if (accepted.size > 0) {
    await tx
      .insertInto("tasks.series_acceptances")
      .values(
        [...accepted].map((member_id) => ({ house_id: houseId, series_id: newId, member_id })),
      )
      .execute();
  }

  const moved = await tx
    .updateTable("tasks.tasks")
    .set({
      series_id: newId,
      occurrence_number: sql<number>`occurrence_number - ${number}`,
    })
    .where("house_id", "=", houseId)
    .where("series_id", "=", old.id)
    // Deleted "just this one" (detached) too: the new series mustn't make that date again.
    .where((eb) => eb.or([eb("deleted_at", "is", null), eb("detached", "=", true)]))
    .where(sql<boolean>`occurs_on >= ${day}::date`)
    .returning([
      "id",
      "status",
      "detached",
      "occurrence_number",
      (eb) => eb.cast<string>("occurs_on", "text").as("occurs_on"),
      sql<boolean>`deleted_at is not null`.as("deleted"),
    ])
    .execute();

  // Series split off later: ended before they start, their kept occurrences
  // moved here (numbered as the new series counts, where its rule has the
  // date), the rest replaced.
  const later = await laterSplitsOf(tx, houseId, old.id, newId);
  if (later.length > 0) {
    // The old series ended where the later one began; the new one runs to
    // where the last of them ends (never, if any of them doesn't).
    const { rows: ends } = await sql<{ ends_on: string | null }>`
      select max(ends_on)::text as ends_on from tasks.series
      where id = any(${later}::uuid[])
      having count(*) = count(ends_on)`.execute(tx);
    await tx
      .updateTable("tasks.series")
      .set({ ends_on: ends[0]?.ends_on ?? null })
      .where("id", "=", newId)
      .execute();
    await tx
      .updateTable("tasks.series")
      .set({ ends_on: sql`starts_on - 1` })
      .where("id", "in", later)
      .execute();
    await tx
      .updateTable("tasks.tasks")
      .set({ deleted_at: sql`now()`, detached: false })
      .where("series_id", "in", later)
      .where("deleted_at", "is", null)
      .where("detached", "=", false)
      .where("status", "not in", ["done", "cancelled"])
      .execute();
    const kept = await tx
      .updateTable("tasks.tasks")
      .set({ series_id: newId })
      .where("series_id", "in", later)
      .where((eb) => eb.or([eb("deleted_at", "is", null), eb("detached", "=", true)]))
      .returning([
        "id",
        "status",
        "detached",
        "occurrence_number",
        (eb) => eb.cast<string>("occurs_on", "text").as("occurs_on"),
        sql<boolean>`deleted_at is not null`.as("deleted"),
      ])
      .execute();
    if (kept.length > 0) {
      const newSeries = (await readSeries(tx, houseId, newId))!;
      const last = kept.reduce((max, row) => (row.occurs_on > max ? row.occurs_on : max), day);
      const numbers = new Map(
        occurrenceDates(ruleOf(newSeries), day, last).map((each) => [each.day, each.number]),
      );
      for (const row of kept) {
        const renumbered = numbers.get(row.occurs_on);
        if (renumbered !== undefined && renumbered !== row.occurrence_number) {
          await tx
            .updateTable("tasks.tasks")
            .set({ occurrence_number: renumbered })
            .where("id", "=", row.id)
            .execute();
          row.occurrence_number = renumbered;
        }
      }
      moved.push(...kept);
    }
  }

  return {
    series: (await readSeries(tx, houseId, newId))!,
    moved: moved
      .map((row) => ({
        id: row.id,
        status: row.status as TaskStatus,
        detached: row.detached,
        deleted: row.deleted,
        occurrenceNumber: row.occurrence_number!,
        occursOn: row.occurs_on,
      }))
      .sort((a, b) => a.occursOn.localeCompare(b.occursOn)),
  };
}

/** Every series split off `seriesId` (and off those, and so on) that isn't deleted, but `except`. */
async function laterSplitsOf(
  tx: Transaction,
  houseId: string,
  seriesId: string,
  except: string,
): Promise<string[]> {
  const { rows } = await sql<{ id: string }>`
    with recursive later as (
      select id from tasks.series
       where house_id = ${houseId} and split_from = ${seriesId} and id <> ${except}
         and deleted_at is null
      union
      select s.id from tasks.series s join later on s.split_from = later.id
       where s.house_id = ${houseId} and s.deleted_at is null
    )
    select id from later`.execute(tx);
  return rows.map((row) => row.id);
}

/** An occurrence that moved to the new series when it was split. */
export type MovedOccurrence = {
  id: string;
  status: TaskStatus;
  detached: boolean;
  /** Deleted "just this one": moved only to keep its date empty. */
  deleted: boolean;
  occurrenceNumber: number;
  occursOn: Day;
};

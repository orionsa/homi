import { sql } from "kysely";

import type { CurrentMember } from "@/modules/identity";
import type { Transaction } from "@/lib/db/transaction";
import { todayIn, type Day } from "@/lib/months";

import { TaskError } from "../errors";
import { addDays } from "../rules/calendar-layout";
import { occurrenceDates, rotationAssignee } from "../rules/occurrences";
import type { TaskStatus, updateTaskSchema } from "../schemas";
import {
  firstDateFrom,
  makeOccurrences,
  OCCURRENCES_AHEAD_DAYS,
  readSeries,
  rotationOf,
  ruleOf,
  splitSeries,
  type SeriesRow,
} from "../series";
import { zonedMoment } from "../times";
import { appointmentTimes } from "./appointment-times";
import { notifyAskedInSeries, withdrawAll, withdrawAsking } from "../notify";
import { refreshTaskReminders } from "../reminders";
import { assertActiveAdult } from "./assignment";
import { assertSeen, writeForWhom, type LockedTask } from "./task-store";

/**
 * "From now on" for an occurrence of a repeating task (spec 007, AC-9.6,
 * AC-9.7; research R5). "Just this one" is the ordinary change or delete of
 * one row, in updateTask and deleteTask.
 */

type Changes = ReturnType<typeof updateTaskSchema.parse>;
type House = CurrentMember["house"];

/** An occurrence, as the series changes need it. */
type LockedOccurrence = LockedTask & {
  seriesId: string;
  occursOn: Day;
  occurrenceNumber: number;
};

export function isOccurrence(task: LockedTask): task is LockedOccurrence {
  return task.seriesId !== null && task.occursOn !== null && task.occurrenceNumber !== null;
}

/**
 * Whether a change to this task needs "just this one" or "from now on": an
 * occurrence whose series isn't deleted. One left behind by "Delete, from
 * now on" (Done or Cancelled, kept as the record) is a task of its own.
 */
export async function asksForScope(
  tx: Transaction,
  houseId: string,
  task: LockedTask,
): Promise<boolean> {
  if (!isOccurrence(task)) return false;
  return (await readSeries(tx, houseId, task.seriesId)) !== undefined;
}

/**
 * Changes an occurrence and every later one not changed on its own, never an
 * earlier one (AC-9.6). The series is split there (`splitSeries`) and the
 * new series takes the changes: its template, and its rule or rotation when
 * they're given.
 *
 * - If the dates stay the same, the occurrences are changed in place: they
 *   keep their status and assignee, unless the assignee or the rotation
 *   changed, which gives each the new turn.
 * - If the dates change, they're replaced: hidden (not in "Deleted": nobody
 *   deleted them) and the new series makes its own.
 *
 * An occurrence changed "just this one" stays as it is, even on a date the
 * new rule doesn't have (plan, flagged point 2).
 */
export async function changeFromNow(
  tx: Transaction,
  callerId: string,
  house: House,
  task: LockedOccurrence,
  changes: Changes,
): Promise<void> {
  const day = task.occursOn;
  const whoChanged =
    changes.rotation !== undefined ||
    (changes.assigneeId !== undefined && changes.assigneeId !== task.assigneeId);
  if (whoChanged) {
    if (changes.seenStatus === undefined) throw new TaskError("invalid");
    assertSeen(task, changes.seenStatus);
    for (const id of changes.rotation ?? []) if (id !== callerId) await assertActiveAdult(tx, id);
    if (changes.assigneeId && changes.assigneeId !== callerId) {
      await assertActiveAdult(tx, changes.assigneeId);
    }
  }

  const { series: before, moved } = await splitSeries(tx, house.id, task);
  // What changes: the occurrence itself, and the later ones still to do that
  // weren't changed on their own.
  const finished = (status: TaskStatus) => status === "done" || status === "cancelled";
  const changing = moved.filter(
    (row) => row.id === task.id || (!finished(row.status) && !row.detached && !row.deleted),
  );

  // The new template (AC-3.1, AC-3.3: changing the type follows the same rules).
  const type = changes.type ?? before.type;
  if (before.type === "appointment" && type === "todo" && !changes.confirmDrop) {
    throw new TaskError("type-change-needs-confirm");
  }
  const startTime =
    type === "appointment" ? (changes.startTime ?? before.start_time?.slice(0, 5)) : null;
  if (type === "appointment" && !startTime) throw new TaskError("invalid");
  const endTime =
    type === "appointment"
      ? changes.endTime !== undefined
        ? changes.endTime
        : (before.end_time?.slice(0, 5) ?? null)
      : null;
  if (type === "appointment") appointmentTimes(day, startTime!, endTime, house.timeZone);
  const rule = changes.repeat ? { ...changes.repeat, startsOn: day } : null;

  await tx
    .updateTable("tasks.series")
    .set({
      type,
      ...(changes.title !== undefined ? { title: changes.title } : {}),
      ...(changes.description !== undefined ? { description: changes.description } : {}),
      ...(changes.forWhom !== undefined ? { for_whom: changes.forWhom } : {}),
      ...(changes.eventId !== undefined ? { event_id: changes.eventId } : {}),
      // Spec 008 (AC-4.8): later occurrences get the new reminder.
      ...(changes.reminder !== undefined ? { reminder: changes.reminder } : {}),
      start_time: startTime ?? null,
      end_time: endTime ?? null,
      location:
        type === "appointment"
          ? changes.location !== undefined
            ? changes.location
            : before.location
          : null,
      ...(whoChanged
        ? { assignee_id: changes.rotation ? null : (changes.assigneeId ?? null) }
        : {}),
      ...(rule
        ? {
            frequency: rule.frequency,
            interval: rule.interval,
            weekdays: rule.weekdays ?? null,
            month_day: rule.monthDay ?? null,
            month_week: rule.monthWeek ?? null,
            month_weekday: rule.monthWeekday ?? null,
            ends_on: rule.endsOn ?? null,
            end_count: rule.endCount ?? null,
          }
        : {}),
    })
    .where("id", "=", before.id)
    .execute();

  if (whoChanged) {
    await tx
      .updateTable("tasks.series_rotation")
      .set({ deleted_at: sql`now()` })
      .where("series_id", "=", before.id)
      .where("deleted_at", "is", null)
      .execute();
    const rotation = changes.rotation ?? [];
    if (rotation.length > 0) {
      await tx
        .insertInto("tasks.series_rotation")
        .values(
          rotation.map((member_id, position) => ({
            house_id: house.id,
            series_id: before.id,
            member_id,
            position,
          })),
        )
        .execute();
    }
    // Choosing yourself is accepting your own turns (as createTask does).
    if (rotation.includes(callerId) || changes.assigneeId === callerId) {
      await tx
        .insertInto("tasks.series_acceptances")
        .values({ house_id: house.id, series_id: before.id, member_id: callerId })
        .onConflict((conflict) =>
          conflict.columns(["series_id", "member_id"]).where("deleted_at", "is", null).doNothing(),
        )
        .execute();
    }
  }

  const after = (await readSeries(tx, house.id, before.id))!;
  const today = todayIn(house.timeZone);
  const ahead = addDays(today, OCCURRENCES_AHEAD_DAYS);
  const last = moved.reduce((latest, row) => (row.occursOn > latest ? row.occursOn : latest), day);
  const until = last > ahead ? last : ahead;
  const sameDates =
    rule === null ||
    sameDays(
      occurrenceDates(ruleOf(before), day, until).map((each) => each.day),
      occurrenceDates(ruleOf(after), day, until).map((each) => each.day),
    );

  if (!sameDates) {
    // Replaced: hidden for good (not detached, so "Deleted" doesn't list
    // them). A finished one stays, as the record of what was done that day.
    const replaced = changing.filter((row) => !finished(row.status)).map((row) => row.id);
    if (replaced.length > 0) {
      await tx
        .updateTable("tasks.tasks")
        .set({ deleted_at: sql`now()`, detached: false })
        .where("id", "in", replaced)
        .execute();
      // Spec 008 (R5): nothing about the replaced dates applies any more.
      await withdrawAll(tx, replaced);
    }
    const first = firstDateFrom(ruleOf(after), day);
    if (first === null) throw new TaskError("invalid");
    await makeOccurrences(tx, house.id, house.timeZone, after, day, first > until ? first : until);
    // Spec 008 (AC-3.1): each adult whose turns now wait is asked once.
    await notifyAskedInSeries(tx, house.id, after.id, callerId);
    return;
  }

  const rotation = whoChanged ? await rotationOf(tx, after.id) : [];
  const accepted = whoChanged ? await acceptedOf(tx, after.id) : new Set<string>();
  for (const row of changing) {
    const open = !finished(row.status);
    const assignee = after.assignee_id ?? rotationAssignee(row.occurrenceNumber, rotation);
    await tx
      .updateTable("tasks.tasks")
      .set({
        ...templateColumns(after, row.occursOn, house.timeZone),
        detached: false,
        ...(whoChanged && open
          ? {
              status: (assignee === null
                ? "open"
                : accepted.has(assignee)
                  ? "accepted"
                  : "waiting") satisfies TaskStatus,
              assignee_id: assignee,
              assigned_by: assignee === null ? null : callerId,
              declined_by: null,
              decline_reason: null,
            }
          : {}),
      })
      .where("id", "=", row.id)
      .execute();
    if (changes.forWhom) await writeForWhom(tx, house.id, row.id, changes.forWhom);
  }
  // Spec 008 (AC-4.7): their reminders follow the new dates, times and choice.
  await refreshTaskReminders(
    tx,
    house.timeZone,
    changing.map((row) => row.id),
  );
  // Dates of a series split off later, replaced by splitSeries.
  await makeOccurrences(tx, house.id, house.timeZone, after, day, until);
  if (whoChanged) {
    // Spec 008: the old asks no longer apply (R5); each adult whose turns now
    // wait is asked once (AC-3.1).
    await withdrawAsking(
      tx,
      changing.filter((row) => !finished(row.status)).map((row) => row.id),
    );
    await notifyAskedInSeries(tx, house.id, after.id, callerId);
  }
}

/**
 * Deletes an occurrence and every later one not Done or Cancelled, as one
 * item in "Deleted" (AC-9.7): the series is split there, and the new series
 * and its occurrences are deleted together, with one `deleted_at`. Restoring
 * brings back the same rows and the series goes on (restoreTask). Earlier
 * occurrences stay.
 */
export async function deleteFromNow(
  tx: Transaction,
  houseId: string,
  task: LockedOccurrence,
): Promise<void> {
  const { series, moved } = await splitSeries(tx, houseId, task);
  await tx
    .updateTable("tasks.series")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", series.id)
    .execute();
  // The occurrence itself, and the later ones not Done or Cancelled (those
  // stay, as the record of what was done).
  // One deleted "just this one" stays as it was, so restoring this brings back only what it deleted.
  const deleting = moved
    .filter(
      (row) =>
        row.id === task.id || (!row.deleted && row.status !== "done" && row.status !== "cancelled"),
    )
    .map((row) => row.id);
  await tx
    .updateTable("tasks.tasks")
    .set({ deleted_at: sql`now()` })
    .where("id", "in", deleting)
    .execute();
  // Spec 008 (R5): nothing about them applies any more.
  await withdrawAll(tx, deleting);
}

/** The template's columns for an occurrence on `day` (as makeOccurrences writes them). */
function templateColumns(series: SeriesRow, day: Day, timeZone: string) {
  const common = {
    type: series.type,
    title: series.title,
    description: series.description,
    event_id: series.event_id,
    reminder: series.reminder,
  };
  if (series.type === "todo") {
    return { ...common, due_on: day, starts_at: null, ends_at: null, location: null };
  }
  return {
    ...common,
    due_on: null,
    starts_at: zonedMoment(day, series.start_time!.slice(0, 5), timeZone),
    ends_at: series.end_time ? zonedMoment(day, series.end_time.slice(0, 5), timeZone) : null,
    location: series.location,
  };
}

async function acceptedOf(tx: Transaction, seriesId: string): Promise<Set<string>> {
  const rows = await tx
    .selectFrom("tasks.series_acceptances")
    .select("member_id")
    .where("series_id", "=", seriesId)
    .where("deleted_at", "is", null)
    .execute();
  return new Set(rows.map((row) => row.member_id));
}

function sameDays(a: readonly Day[], b: readonly Day[]): boolean {
  return a.length === b.length && a.every((day, index) => day === b[index]);
}

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { refusalsAsTaskErrors, TaskError } from "../errors";
import { assertActiveMembers } from "../members";
import { addDays } from "../rules/calendar-layout";
import { createTaskSchema } from "../schemas";
import { firstDateFrom, makeOccurrences, OCCURRENCES_AHEAD_DAYS, readSeries } from "../series";
import { appointmentTimes } from "./appointment-times";
import { assertActiveAdult, assignmentOf } from "./assignment";
import { notifyAsked, notifyAskedInSeries } from "../notify";
import { houseDefaultsOf, refreshTaskReminders } from "../reminders";
import { assertLiveEvent } from "./event-store";
import { writeForWhom } from "./task-store";

type NewTask = ReturnType<typeof createTaskSchema.parse>;

/**
 * Adds a to-do or an appointment (spec 007, AC-1.1, AC-1.2, AC-1.4, AC-3.1;
 * contracts/tasks-module.md).
 * Only the title is needed. With no assignee it's Open, in the open pool;
 * choosing yourself makes it Accepted, another adult Waiting for their
 * answer (AC-2.1). Added from an event, it's an ordinary task linked to it
 * (AC-6.3). Who created it is recorded by the database (`created_by`).
 *
 * With a repeat rule it's a repeating task (AC-9.1, AC-9.2): see
 * `createSeries`.
 *
 * @returns the new task's id; for a repeating task, its first occurrence's
 */
export async function createTask(tx: Transaction, input: unknown): Promise<string> {
  const { member, house } = await requireMember(tx);
  const task = createTaskSchema.parse(input);
  const forWhom = task.forWhom ?? [];
  await assertActiveMembers(tx, house.id, forWhom);
  if (task.eventId) await assertLiveEvent(tx, house.id, task.eventId);
  // Spec 008 (AC-4.1, AC-4.5): its reminder, the house's default unless chosen.
  const reminder = task.reminder ?? (await houseDefaultsOf(tx, house.id)).taskReminder;
  if (task.repeat) return createSeries(tx, { ...task, reminder }, member.id, house);

  const assignment = await assignmentOf(
    tx,
    { status: "open", assigneeId: null },
    task.assigneeId ?? null,
    member.id,
  );

  // A to-do has a due date; an appointment a start, an end and a place (AC-3.1).
  const when =
    task.type === "todo"
      ? { due_on: task.dueOn ?? null }
      : {
          ...appointmentTimes(task.date, task.startTime, task.endTime, house.timeZone),
          location: task.location ?? null,
        };

  return refusalsAsTaskErrors(async () => {
    const { id } = await tx
      .insertInto("tasks.tasks")
      .values({
        house_id: house.id,
        type: task.type,
        title: task.title,
        description: task.description ?? null,
        event_id: task.eventId ?? null,
        ...when,
        status: "open",
        ...assignment,
        reminder,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await refreshTaskReminders(tx, house.timeZone, [id]);
    await writeForWhom(tx, house.id, id, forWhom);
    // Spec 008 (AC-3.1): another adult is asked to take it.
    if (assignment?.status === "waiting" && assignment.assignee_id) {
      await notifyAsked(
        tx,
        house.id,
        { id, title: task.title, assigneeId: assignment.assignee_id },
        member.id,
      );
    }
    return id;
  });
}

/**
 * A repeating task (AC-9.1, AC-9.2, AC-9.4; research R5): the series (its
 * rule and the template each occurrence is made from), its rotation in
 * order, and, in the same transaction, its occurrences up to 60 days ahead.
 * The first occurrence is always made, even when it's further away, so the
 * task is in the lists from the start.
 *
 * Choosing yourself, alone or in the rotation, is accepting your own turns,
 * as choosing yourself for one task is (AC-2.1): the series records your
 * acceptance. Everyone else's turns wait until they accept one (AC-9.3).
 */
async function createSeries(
  tx: Transaction,
  task: NewTask,
  callerId: string,
  house: { id: string; timeZone: string },
): Promise<string> {
  const rule = task.repeat!;
  const rotation = task.rotation ?? [];
  const assigneeId = task.assigneeId ?? null;
  for (const id of rotation) if (id !== callerId) await assertActiveAdult(tx, id);
  if (assigneeId && assigneeId !== callerId) await assertActiveAdult(tx, assigneeId);

  // An appointment's times are the same every time, on the house's clocks.
  if (task.type === "appointment") {
    appointmentTimes(rule.startsOn, task.startTime, task.endTime, house.timeZone);
  }

  const today = todayIn(house.timeZone);
  const from = rule.startsOn > today ? rule.startsOn : today;
  const first = firstDateFrom(rule, from);
  // The rule gives no date from today on (it ends before its first day comes).
  if (first === null) throw new TaskError("invalid");

  return refusalsAsTaskErrors(async () => {
    const { id: seriesId } = await tx
      .insertInto("tasks.series")
      .values({
        house_id: house.id,
        frequency: rule.frequency,
        interval: rule.interval,
        weekdays: rule.weekdays ?? null,
        month_day: rule.monthDay ?? null,
        month_week: rule.monthWeek ?? null,
        month_weekday: rule.monthWeekday ?? null,
        starts_on: rule.startsOn,
        ends_on: rule.endsOn ?? null,
        end_count: rule.endCount ?? null,
        type: task.type,
        title: task.title,
        description: task.description ?? null,
        location: task.type === "appointment" ? (task.location ?? null) : null,
        start_time: task.type === "appointment" ? task.startTime : null,
        end_time: task.type === "appointment" ? (task.endTime ?? null) : null,
        for_whom: task.forWhom ?? [],
        assignee_id: assigneeId,
        event_id: task.eventId ?? null,
        reminder: task.reminder!,
      })
      .returning("id")
      .executeTakeFirstOrThrow();

    if (rotation.length > 0) {
      await tx
        .insertInto("tasks.series_rotation")
        .values(
          rotation.map((member_id, position) => ({
            house_id: house.id,
            series_id: seriesId,
            member_id,
            position,
          })),
        )
        .execute();
    }
    if (assigneeId === callerId || rotation.includes(callerId)) {
      await tx
        .insertInto("tasks.series_acceptances")
        .values({ house_id: house.id, series_id: seriesId, member_id: callerId })
        .execute();
    }

    const series = (await readSeries(tx, house.id, seriesId))!;
    const ahead = addDays(today, OCCURRENCES_AHEAD_DAYS);
    const made = await makeOccurrences(
      tx,
      house.id,
      house.timeZone,
      series,
      from,
      first > ahead ? first : ahead,
    );
    // Spec 008 (AC-3.1): each adult whose turns wait is asked once.
    await notifyAskedInSeries(tx, house.id, seriesId, callerId);
    return made[0]!;
  });
}

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { eventStart, selectEventColumns, toEventSummaries, type EventSummary } from "./event-rows";
import { selectTaskColumns, toSummaries, type TaskSummary } from "./task-rows";

/** One row of Today's "Today" section: a task or an event. */
export type TodayItem =
  { kind: "task"; task: TaskSummary } | { kind: "event"; event: EventSummary };

/**
 * Today's "Today" section (spec 008, AC-8.2; research R13), on the house's
 * clocks:
 *
 * 1. today's appointments and time-slot events, by time;
 * 2. all-day events of today and events over several days covering today;
 * 3. to-dos due today;
 * 4. the caller's own overdue to-dos (waiting for them or accepted by
 *    them), oldest first, each marked `overdue`.
 *
 * Done, cancelled and deleted tasks and deleted events are left out.
 */
export async function listToday(tx: Transaction, now: Date = new Date()): Promise<TodayItem[]> {
  const { member, house } = await requireMember(tx);
  const zone = house.timeZone;
  const today = todayIn(zone, now);

  const taskRows = await selectTaskColumns(tx.selectFrom("tasks.tasks"))
    .where("tasks.tasks.house_id", "=", house.id)
    .where("tasks.tasks.deleted_at", "is", null)
    .where("tasks.tasks.status", "not in", ["done", "cancelled"])
    .where(
      sql<boolean>`(
        (tasks.tasks.type = 'appointment'
          and (tasks.tasks.starts_at at time zone ${zone})::date = ${today}::date)
        or (tasks.tasks.type = 'todo' and tasks.tasks.due_on = ${today}::date)
        or (tasks.tasks.type = 'todo' and tasks.tasks.due_on < ${today}::date
            and tasks.tasks.assignee_id = ${member.id}
            and tasks.tasks.status in ('waiting', 'accepted')))`,
    )
    .orderBy(
      sql`coalesce(tasks.tasks.starts_at, tasks.tasks.due_on::timestamp at time zone ${zone})`,
    )
    .orderBy("tasks.tasks.created_at")
    .orderBy("tasks.tasks.id")
    .execute();
  const tasks = await toSummaries(tx, zone, taskRows, now);

  const eventRows = await selectEventColumns(tx.selectFrom("tasks.events"))
    .where("tasks.events.house_id", "=", house.id)
    .where("tasks.events.deleted_at", "is", null)
    .where(
      sql<boolean>`(
        (tasks.events.kind = 'slot' and (tasks.events.starts_at at time zone ${zone})::date = ${today}::date)
        or (tasks.events.kind = 'all_day' and tasks.events.start_on = ${today}::date)
        or (tasks.events.kind = 'days'
            and ${today}::date between tasks.events.start_on and tasks.events.end_on))`,
    )
    .orderBy(eventStart(zone))
    .orderBy("tasks.events.created_at")
    .orderBy("tasks.events.id")
    .execute();
  const events = await toEventSummaries(tx, eventRows);

  const timed: { at: number; item: TodayItem }[] = [
    ...tasks
      .filter((task) => task.startsAt)
      .map((task) => ({ at: task.startsAt!.getTime(), item: { kind: "task", task } as const })),
    ...events
      .filter((event) => event.startsAt)
      .map((event) => ({ at: event.startsAt!.getTime(), item: { kind: "event", event } as const })),
  ];
  // Stable: a task and an event at the same time keep tasks first.
  timed.sort((a, b) => a.at - b.at);
  return [
    ...timed.map(({ item }) => item),
    ...events
      .filter((event) => !event.startsAt)
      .map((event): TodayItem => ({ kind: "event", event })),
    ...tasks
      .filter((task) => !task.startsAt && !task.overdue)
      .map((task): TodayItem => ({ kind: "task", task })),
    ...tasks
      .filter((task) => !task.startsAt && task.overdue)
      .map((task): TodayItem => ({ kind: "task", task })),
  ];
}

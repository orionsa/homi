import { sql, type SelectQueryBuilder } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import type { DB } from "@/lib/db/types";
import { todayIn, type Day } from "@/lib/months";
import { getMemberLabels } from "@/modules/identity";

import type { RenewalKind, TaskStatus, TaskType } from "../schemas";

/** A member named on a task, as lists show them (former members marked, AC-10.3). */
export type TaskPerson = {
  id: string;
  name: string;
  color: number;
  photoPath: string | null;
  former: boolean;
};

/** One task in a list (AC-4.4; contracts/routes.md `/tasks`). */
export type TaskSummary = {
  id: string;
  type: TaskType;
  title: string;
  status: TaskStatus;
  /** A to-do's due date, in the house's time zone. */
  dueOn: Day | null;
  /** An appointment's start and end. */
  startsAt: Date | null;
  endsAt: Date | null;
  assignee: TaskPerson | null;
  /** Who set the current assignee (AC-2.1). */
  assignedBy: TaskPerson | null;
  /** The last decline, until someone takes or assigns the task (AC-2.5). */
  declined: { by: TaskPerson | null; reason: string | null } | null;
  forWhom: TaskPerson[];
  /** The event it's linked to, while the event isn't deleted (AC-6.3, AC-6.6). */
  event: { id: string; title: string } | null;
  /** A to-do due before today, not yet done or cancelled (AC-1.11). */
  overdue: boolean;
  doneAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  /**
   * A document's renewal task (spec 010, research R3): which words go before
   * its title, in each person's language. Null for every other task.
   */
  renewalKind: RenewalKind | null;
};

type TaskQuery = SelectQueryBuilder<DB, "tasks.tasks", object>;

/** The columns every task row reads. */
export function selectTaskColumns(query: TaskQuery) {
  return query.select([
    "tasks.tasks.id",
    "tasks.tasks.type",
    "tasks.tasks.title",
    "tasks.tasks.status",
    sql<string | null>`tasks.tasks.due_on::text`.as("due_on"),
    "tasks.tasks.starts_at",
    "tasks.tasks.ends_at",
    "tasks.tasks.assignee_id",
    "tasks.tasks.assigned_by",
    "tasks.tasks.declined_by",
    "tasks.tasks.decline_reason",
    "tasks.tasks.done_at",
    "tasks.tasks.cancelled_at",
    "tasks.tasks.created_at",
    "tasks.tasks.event_id",
    "tasks.tasks.renewal_kind",
  ]);
}

export type TaskColumns = {
  id: string;
  type: string;
  title: string;
  status: string;
  due_on: string | null;
  starts_at: Date | string | null;
  ends_at: Date | string | null;
  assignee_id: string | null;
  assigned_by: string | null;
  declined_by: string | null;
  decline_reason: string | null;
  done_at: Date | string | null;
  cancelled_at: Date | string | null;
  created_at: Date | string;
  event_id: string | null;
  renewal_kind: string | null;
};

const BEFORE_DONE: readonly string[] = ["open", "waiting", "accepted"];

/** A timestamp as a Date, whichever the driver gives. */
export function asDate(value: Date | string): Date;
export function asDate(value: Date | string | null): Date | null;
export function asDate(value: Date | string | null): Date | null {
  if (value === null) return null;
  return value instanceof Date ? value : new Date(value);
}

/** Who each task is for, by task id (rows not deleted). */
export async function forWhomOf(
  tx: Transaction,
  taskIds: readonly string[],
): Promise<Map<string, string[]>> {
  const byTask = new Map<string, string[]>();
  if (taskIds.length === 0) return byTask;
  const rows = await tx
    .selectFrom("tasks.task_for_whom")
    .select(["task_id", "member_id", "created_at"])
    .where("task_id", "in", taskIds)
    .where("deleted_at", "is", null)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  for (const row of rows)
    byTask.set(row.task_id, [...(byTask.get(row.task_id) ?? []), row.member_id]);
  return byTask;
}

/** The titles of the events named, by id, only those not deleted (AC-6.6). */
async function liveEventTitles(
  tx: Transaction,
  eventIds: Iterable<string | null>,
): Promise<Map<string, string>> {
  const ids = [...new Set([...eventIds].filter((id): id is string => id !== null))];
  if (ids.length === 0) return new Map();
  const rows = await tx
    .selectFrom("tasks.events")
    .select(["id", "title"])
    .where("id", "in", ids)
    .where("deleted_at", "is", null)
    .execute();
  return new Map(rows.map((row) => [row.id, row.title]));
}

/** Labels for the members named, by id, through identity (former members included). */
export async function peopleOf(
  tx: Transaction,
  memberIds: Iterable<string | null>,
): Promise<(id: string | null) => TaskPerson | null> {
  const ids = [...new Set([...memberIds].filter((id): id is string => id !== null))];
  const labels = await getMemberLabels(tx, ids);
  return (id) => {
    if (id === null) return null;
    const label = labels.get(id);
    return label ? { id, ...label } : null;
  };
}

/**
 * Turns rows into list rows: names, who it's for, and "Overdue" from today in
 * the house (`now` only for tests of Today around midnight).
 */
export async function toSummaries(
  tx: Transaction,
  timeZone: string,
  rows: readonly TaskColumns[],
  now: Date = new Date(),
): Promise<TaskSummary[]> {
  const forWhom = await forWhomOf(
    tx,
    rows.map((row) => row.id),
  );
  const person = await peopleOf(tx, [
    ...rows.flatMap((row) => [row.assignee_id, row.assigned_by, row.declined_by]),
    ...[...forWhom.values()].flat(),
  ]);
  const events = await liveEventTitles(
    tx,
    rows.map((row) => row.event_id),
  );
  const today = todayIn(timeZone, now);
  const eventOf = (id: string | null) => {
    const title = id === null ? undefined : events.get(id);
    return id !== null && title !== undefined ? { id, title } : null;
  };
  return rows.map((row) => ({
    id: row.id,
    type: row.type as TaskType,
    title: row.title,
    status: row.status as TaskStatus,
    dueOn: row.due_on,
    startsAt: asDate(row.starts_at),
    endsAt: asDate(row.ends_at),
    assignee: person(row.assignee_id),
    assignedBy: person(row.assigned_by),
    declined:
      row.declined_by === null ? null : { by: person(row.declined_by), reason: row.decline_reason },
    forWhom: (forWhom.get(row.id) ?? [])
      .map(person)
      .filter((each): each is TaskPerson => each !== null),
    event: eventOf(row.event_id),
    overdue:
      row.type === "todo" &&
      row.due_on !== null &&
      row.due_on < today &&
      BEFORE_DONE.includes(row.status),
    doneAt: asDate(row.done_at),
    cancelledAt: asDate(row.cancelled_at),
    createdAt: asDate(row.created_at),
    renewalKind: row.renewal_kind as RenewalKind | null,
  }));
}

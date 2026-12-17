import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { listHousesForJobs } from "@/modules/identity";
import { enqueue } from "@/modules/notifications";

/** A reminder found later than this is marked handled without sending (research R9). */
export const REMINDER_LATE_HOURS = 24;

type Due = {
  id: string;
  house_id: string;
  title: string;
  remind_at: Date;
  starts_at: Date | null;
  /** A to-do's due date, or an all-day or multi-day event's first day. */
  day: string | null;
};

/**
 * Due reminders (spec 008, AC-4.2, AC-4.3, AC-4.6, AC-4.7; research R9), for
 * the `tasks-reminders` job every 5 minutes. A task or event is due when its
 * `remind_at` has come and isn't the time it was last handled for
 * (`reminded_for`); a task Done or Cancelled, a deleted one, or one in a
 * deleted house isn't.
 *
 * - A task's reminder goes to its assignee, with Open, and Done for a to-do;
 *   an Open task has no assignee and sends none (the open-pool alert covers
 *   it, AC-3.3).
 * - An event's reminder goes to its adult participants (kids and guests get
 *   none); with none, it sends nothing.
 * - Found more than a day late (the job was down), it's marked handled
 *   without sending: a reminder that late is no use.
 *
 * Each is then marked handled for that time, so it goes once; a later date
 * gives a new time, sent again then. The notification's once-only key is
 * the task or event and its time, so two runs at once send it once.
 * Answers how many notifications were added.
 */
export async function sendDueReminders(tx: Transaction, now: Date = new Date()): Promise<number> {
  // Only houses the jobs serve (not deleted ones): others' rows are never
  // picked up, so they aren't locked and scanned again on every run.
  const houses = (await listHousesForJobs(tx)).map((house) => house.id);
  const late = new Date(now.getTime() - REMINDER_LATE_HOURS * 3_600_000);
  let added = 0;

  const { rows: tasks } = await sql<Due & { type: string; assignee_id: string | null }>`
    select id, house_id, title, type, assignee_id, remind_at, starts_at, due_on::text as day
    from tasks.tasks
    where remind_at is not null and remind_at <= ${now}
      and remind_at is distinct from reminded_for
      and status not in ('done', 'cancelled') and deleted_at is null
      and house_id = any(${houses}::uuid[])
    order by remind_at, id
    for update skip locked
  `.execute(tx);
  for (const task of tasks) {
    if (task.remind_at > late && task.assignee_id) {
      added += await enqueue(
        tx,
        {
          houseId: task.house_id,
          recipients: [task.assignee_id],
          actorMemberId: null,
          type: "task_reminder",
          subject: { type: "task", id: task.id },
          params: { title: task.title, ...when(task) },
          link: `/tasks/${task.id}`,
          actions: task.type === "todo" ? ["done"] : [],
          dedupeKey: `reminder:task:${task.id}:${task.remind_at.toISOString()}`,
        },
        now,
      );
    }
    await handled(tx, "tasks.tasks", task);
  }

  const { rows: events } = await sql<Due>`
    select id, house_id, title, remind_at, starts_at, start_on::text as day
    from tasks.events
    where remind_at is not null and remind_at <= ${now}
      and remind_at is distinct from reminded_for and deleted_at is null
      and house_id = any(${houses}::uuid[])
    order by remind_at, id
    for update skip locked
  `.execute(tx);
  for (const event of events) {
    if (event.remind_at > late) {
      // The notifications module keeps only active adults who sign in.
      const participants = await tx
        .selectFrom("tasks.event_participants")
        .select("member_id")
        .where("event_id", "=", event.id)
        .where("deleted_at", "is", null)
        .where("member_id", "is not", null)
        .execute();
      const recipients = participants.map((row) => row.member_id!);
      if (recipients.length > 0) {
        added += await enqueue(
          tx,
          {
            houseId: event.house_id,
            recipients,
            actorMemberId: null,
            type: "event_reminder",
            subject: { type: "event", id: event.id },
            params: { title: event.title, ...when(event) },
            link: `/events/${event.id}`,
            actions: [],
            dedupeKey: `reminder:event:${event.id}:${event.remind_at.toISOString()}`,
          },
          now,
        );
      }
    }
    await handled(tx, "tasks.events", event);
  }
  return added;
}

/** When it is, for the notification's text: a moment, or a date without a time. */
function when(row: Due): { at: string } | { on: string } {
  return row.starts_at ? { at: row.starts_at.toISOString() } : { on: row.day! };
}

async function handled(
  tx: Transaction,
  table: "tasks.tasks" | "tasks.events",
  row: Due,
): Promise<void> {
  await tx
    .updateTable(table)
    .set({ reminded_for: row.remind_at })
    .where("id", "=", row.id)
    .execute();
}

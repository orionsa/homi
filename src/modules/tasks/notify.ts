import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { enqueue, withdraw, type NotificationType } from "@/modules/notifications";

/**
 * What tasks tells notifications (spec 008, T009; research R5, R9,
 * contracts/notifications-module.md). Each call is in the caller's
 * transaction, so a notification exists only if the change saved, and is
 * taken back in the same step as the change that makes it not apply.
 */

/** The task's page: where every task notification opens. */
const taskLink = (taskId: string) => `/tasks/${taskId}`;

/**
 * Unsent notifications that stop applying once a task is answered, taken or
 * reassigned (R5). Spec 010: a renewal's "Renewal coming up" too.
 */
const ASKING: NotificationType[] = ["task_asked", "task_unassigned_soon", "renewal_coming_up"];
/** And once it's done, cancelled or deleted: its reminder too. */
const ALL_ABOUT_IT: NotificationType[] = [...ASKING, "task_reminder"];

/**
 * "<name> asked you to take", with Accept and Decline (AC-3.1), to the adult a
 * task now waits for. Nobody is notified about their own choice (AC-3.7).
 */
export async function notifyAsked(
  tx: Transaction,
  houseId: string,
  task: { id: string; title: string; assigneeId: string },
  askedBy: string | null,
): Promise<void> {
  await enqueue(tx, {
    houseId,
    recipients: [task.assigneeId],
    actorMemberId: askedBy,
    type: "task_asked",
    subject: { type: "task", id: task.id },
    params: { title: task.title },
    link: taskLink(task.id),
    actions: ["accept", "decline"],
  });
}

/**
 * A repeating task asks each person once (AC-3.1; research R9, R11): for
 * every adult with an occurrence waiting for them, about their earliest one,
 * keyed `series:<id>:asked`, so later occurrences and turns of the rotation
 * ask nobody again. Safe to call after any change to the series.
 *
 * `changedBy` is the person making the change, or null for the daily job. They
 * are the one who asks, even if someone else made the task: a person notifies
 * others only as themself. They're never asked about their own change
 * (AC-3.7). For the job, whoever assigned the turn asks.
 */
export async function notifyAskedInSeries(
  tx: Transaction,
  houseId: string,
  seriesId: string,
  changedBy: string | null,
): Promise<void> {
  const { rows } = await sql<{
    id: string;
    title: string;
    assignee_id: string;
    assigned_by: string | null;
  }>`
    select distinct on (assignee_id) id, title, assignee_id, assigned_by
    from tasks.tasks
    where house_id = ${houseId} and series_id = ${seriesId}
      and status = 'waiting' and deleted_at is null and assignee_id is not null
    order by assignee_id, occurs_on, id
  `.execute(tx);
  for (const row of rows) {
    // Nobody is asked about a turn they gave themself.
    if (row.assignee_id === row.assigned_by) continue;
    await enqueue(tx, {
      houseId,
      recipients: [row.assignee_id],
      actorMemberId: changedBy ?? row.assigned_by,
      type: "task_asked",
      subject: { type: "task", id: row.id },
      params: { title: row.title },
      link: taskLink(row.id),
      actions: ["accept", "decline"],
      dedupeKey: `series:${seriesId}:asked`,
    });
  }
}

/** "<name> accepted" or "declined", with the reason (AC-3.2), to whoever asked. */
export async function notifyAnswered(
  tx: Transaction,
  houseId: string,
  task: { id: string; title: string; askedBy: string | null },
  answeredBy: string,
  answer: "accepted" | "declined",
  reason: string | null,
): Promise<void> {
  if (!task.askedBy) return;
  await enqueue(tx, {
    houseId,
    recipients: [task.askedBy],
    actorMemberId: answeredBy,
    type: "task_answered",
    subject: { type: "task", id: task.id },
    params: { title: task.title, answer, reason },
    link: taskLink(task.id),
  });
}

/** The start of a comment, as a notification shows it: at most 100 characters. */
export function commentStart(body: string): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length <= 100 ? flat : `${flat.slice(0, 99).trimEnd()}…`;
}

/**
 * A new comment (AC-3.4), to the task's assignee and its creator, once each,
 * never its author (AC-3.7).
 */
export async function notifyComment(
  tx: Transaction,
  houseId: string,
  task: { id: string; title: string; assigneeId: string | null; createdBy: string | null },
  authorId: string,
  body: string,
): Promise<void> {
  const recipients = [task.assigneeId, task.createdBy].filter((id): id is string => id !== null);
  if (recipients.length === 0) return;
  await enqueue(tx, {
    houseId,
    recipients,
    actorMemberId: authorId,
    type: "task_comment",
    subject: { type: "task", id: task.id },
    params: { title: task.title, comment: commentStart(body) },
    link: taskLink(task.id),
  });
}

/** Taken, answered or reassigned: its "asked" and "nobody has taken" no longer apply (R5). */
export async function withdrawAsking(tx: Transaction, taskIds: readonly string[]): Promise<void> {
  for (const id of taskIds) await withdraw(tx, { subject: { type: "task", id }, types: ASKING });
}

/**
 * A reminder waiting to be sent (held back by quiet hours, for example) no
 * longer applies: its time changed, its task went to someone else, or its
 * event was deleted (AC-4.7; R5). A new one comes at the new time.
 */
export async function withdrawReminders(
  tx: Transaction,
  subject: { type: "task" | "event"; ids: readonly string[] },
): Promise<void> {
  const types: NotificationType[] = [subject.type === "task" ? "task_reminder" : "event_reminder"];
  for (const id of subject.ids) await withdraw(tx, { subject: { type: subject.type, id }, types });
}

/** Done, cancelled or deleted: nothing about it applies any more, reminders included (R5). */
export async function withdrawAll(tx: Transaction, taskIds: readonly string[]): Promise<void> {
  for (const id of taskIds) {
    await withdraw(tx, { subject: { type: "task", id }, types: ALL_ABOUT_IT });
  }
}

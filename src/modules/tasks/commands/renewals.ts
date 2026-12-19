import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { listActiveMemberIds } from "@/modules/identity";

import { requireMember } from "../current";
import { refusalsAsTaskErrors, TaskError } from "../errors";
import { houseDefaultsOf, refreshTaskReminders } from "../reminders";
import { daySchema, idSchema, RENEWAL_KINDS, titleSchema } from "../schemas";
import { forWhomOf } from "../queries/task-rows";
import { cancelTask } from "./cancelTask";
import { markDone } from "./markDone";
import { writeForWhom } from "./task-store";

/**
 * Renewal tasks (spec 010, research R3; contracts/documents-module.md, "What
 * documents call in tasks"). The documents module calls these in its own
 * transaction, with the house passed in: the renewals job has no signed-in
 * member. A renewal task is an ordinary to-do; these only create it and
 * keep it in step with its document. Everything else (taking, assigning,
 * declining, comments, reminders, the 2-day alert) is spec 007's and 008's.
 */

const houseSchema = z.object({
  houseId: idSchema,
  /** The house's time zone, for the reminder's time. */
  timeZone: z.string().min(1),
});

const createRenewalSchema = houseSchema.extend({
  documentId: idSchema,
  kind: z.enum(RENEWAL_KINDS),
  name: titleSchema,
  dueOn: daySchema,
  forWhom: idSchema.nullable(),
});

const syncRenewalSchema = houseSchema.extend({
  taskId: idSchema,
  kind: z.enum(RENEWAL_KINDS),
  name: titleSchema,
  dueOn: daySchema,
  forWhom: idSchema.nullable(),
});

const renewalTaskSchema = z.object({ houseId: idSchema, taskId: idSchema });

const BEFORE_DONE: readonly string[] = ["open", "waiting", "accepted"];

/**
 * Adds a renewal task (AC-4.1, AC-4.4, AC-4.5): an Open to-do with no
 * assignee, due on the expiry date, titled by the document's name, for the
 * document's member, with the house's default reminder (spec 008). Who
 * created it is recorded by the database: the adult who saved the document,
 * or nobody ("Homi") from the job.
 *
 * @returns the new task's id
 */
export async function createRenewalTask(tx: Transaction, input: unknown): Promise<string> {
  const task = createRenewalSchema.parse(input);
  const forWhom = await forWhomFrom(tx, task.houseId, task.forWhom, []);
  const { taskReminder } = await houseDefaultsOf(tx, task.houseId);
  return refusalsAsTaskErrors(async () => {
    const { id } = await tx
      .insertInto("tasks.tasks")
      .values({
        house_id: task.houseId,
        type: "todo",
        title: task.name,
        due_on: task.dueOn,
        status: "open",
        reminder: taskReminder,
        renewal_document_id: task.documentId,
        renewal_kind: task.kind,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await refreshTaskReminders(tx, task.timeZone, [id]);
    await writeForWhom(tx, task.houseId, id, forWhom);
    return id;
  });
}

/**
 * Keeps an open renewal task in step with its document (AC-4.6, research
 * R3): its kind, title, due date (and with it the reminder) and for-whom. A
 * task that is done or cancelled, deleted, or not a renewal task, is left
 * alone. The task is locked first, so the answer holds until the
 * transaction ends: a "Mark done" at the same moment waits for it.
 *
 * @returns whether the task was open and was changed
 */
export async function syncRenewalTask(tx: Transaction, input: unknown): Promise<boolean> {
  const change = syncRenewalSchema.parse(input);
  const task = await lockRenewalTask(tx, change.houseId, change.taskId);
  if (!task || !BEFORE_DONE.includes(task.status)) return false;
  const current = (await forWhomOf(tx, [change.taskId])).get(change.taskId) ?? [];
  const forWhom = await forWhomFrom(tx, change.houseId, change.forWhom, current);
  await refusalsAsTaskErrors(() =>
    tx
      .updateTable("tasks.tasks")
      .set({ title: change.name, due_on: change.dueOn, renewal_kind: change.kind })
      .where("id", "=", change.taskId)
      .execute(),
  );
  await refreshTaskReminders(tx, change.timeZone, [change.taskId]);
  await writeForWhom(tx, change.houseId, change.taskId, forWhom);
  return true;
}

/**
 * Marks an open renewal task Done by the signed-in adult, as "Mark done"
 * does (spec 010, AC-5.4: a new expiry date entered on the document).
 * Nothing for a task already done or cancelled, deleted, or not a renewal.
 */
export async function finishRenewalTask(tx: Transaction, input: unknown): Promise<void> {
  const { houseId, taskId } = renewalTaskSchema.parse(input);
  const status = await openRenewalStatus(tx, houseId, taskId);
  if (status) await markDone(tx, taskId, { seenStatus: status });
}

/**
 * Cancels an open renewal task by the signed-in adult, as "Cancel" does
 * (spec 010, AC-6.2: its document was deleted). Nothing for a task already
 * done or cancelled, deleted, or not a renewal.
 */
export async function cancelRenewalTask(tx: Transaction, input: unknown): Promise<void> {
  const { houseId, taskId } = renewalTaskSchema.parse(input);
  const status = await openRenewalStatus(tx, houseId, taskId);
  if (status) await cancelTask(tx, taskId, { seenStatus: status });
}

/**
 * Who a renewal task is for: the document's member (AC-4.5), kids included.
 * A member who has left the house is kept on a task that already names
 * them, and not added to one that doesn't (spec 007, AC-10.3; spec 010,
 * AC-8.4): their document stays, as "former member", and its renewal goes on.
 */
async function forWhomFrom(
  tx: Transaction,
  houseId: string,
  memberId: string | null,
  current: readonly string[],
): Promise<string[]> {
  if (memberId === null) return [];
  if (current.includes(memberId)) return [memberId];
  return (await listActiveMemberIds(tx, houseId)).has(memberId) ? [memberId] : [];
}

/**
 * The status of a renewal task that is still open, waiting or accepted,
 * with its row locked; null otherwise. Only for the signed-in adult's own
 * house.
 */
async function openRenewalStatus(
  tx: Transaction,
  houseId: string,
  taskId: string,
): Promise<"open" | "waiting" | "accepted" | null> {
  const { house } = await requireMember(tx);
  if (house.id !== houseId) throw new TaskError("not-found");
  const task = await lockRenewalTask(tx, houseId, taskId);
  if (!task || !BEFORE_DONE.includes(task.status)) return null;
  return task.status as "open" | "waiting" | "accepted";
}

/** The renewal task, locked until the transaction ends; null when it's deleted or not a renewal. */
async function lockRenewalTask(
  tx: Transaction,
  houseId: string,
  taskId: string,
): Promise<{ status: string } | null> {
  const row = await tx
    .selectFrom("tasks.tasks")
    .select(["status"])
    .where("id", "=", taskId)
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    .where("renewal_document_id", "is not", null)
    .forUpdate()
    .executeTakeFirst();
  return row ?? null;
}

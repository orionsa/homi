import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { isDay, todayIn } from "@/lib/months";
import { localDayAndTime } from "@/lib/zoned-time";
import { getMemberNames, listAdults, listHousesForJobs } from "@/modules/identity";
import { enqueue, type NotificationAction } from "@/modules/notifications";
import { createRenewalTask, getRenewalTasks } from "@/modules/tasks";

import { isInsideWindow, snoozesThatFit } from "../rules/renewal-state";
import { renewalKindFor, type DocumentType } from "../schemas";
import { requireMember } from "../current";
import { DocumentError } from "../errors";
import { idSchema } from "../schemas";
import { lockDocument } from "./document-store";

/** The house, as renewals need it: which house, and its calendar. */
export type RenewalHouse = { id: string; timeZone: string };

/**
 * Creates a document's renewal task when one is due (research R2; AC-1.9,
 * AC-4.2, AC-4.3, AC-6.3): the document is live, today (in the house's
 * calendar) is inside its window or past its expiry date, and no task was
 * made for this expiry date yet (`renewal_for`).
 *
 * The row is locked first, and `renewal_for` is set in the same
 * transaction as the task, so two saves at once, or a save and the job,
 * create one task: the second finds `renewal_for` already set. Running it
 * twice creates nothing the second time.
 *
 * Then every adult gets "Renewal coming up" (research R5; AC-9.1), with
 * "I'll take it" and the snoozes that fit (AC-9.5), except `actorId`, the
 * adult whose save created it (null from the job: everyone gets it). The
 * task is new and in the open pool, so nobody has been asked yet (AC-9.8).
 *
 * @returns the new task's id, or null when none was due
 */
export async function ensureRenewal(
  tx: Transaction,
  house: RenewalHouse,
  documentId: string,
  actorId: string | null,
  now: Date = new Date(),
): Promise<string | null> {
  const document = await lockDocument(tx, house.id, documentId);
  const today = todayIn(house.timeZone, now);
  if (!isInsideWindow(today, document)) return null;
  if (document.renewalFor === document.expiresOn) return null;
  const taskId = await createRenewalTask(tx, {
    houseId: house.id,
    timeZone: house.timeZone,
    documentId: document.id,
    kind: renewalKindFor(document.type),
    name: document.name,
    dueOn: document.expiresOn,
    forWhom: document.memberId,
  });
  await tx
    .updateTable("documents.documents")
    .set({ renewal_task_id: taskId, renewal_for: sql`expires_on` })
    .where("id", "=", document.id)
    .execute();

  await sendComingUp(tx, {
    house,
    document,
    taskId,
    recipients: await listAdults(tx, house.id),
    actorId,
    dedupeKey: `renewal:${taskId}:coming-up`,
    now,
  });
  return taskId;
}

/** From when on the job makes a house's renewal tasks, on its clocks (research R4). */
export const RENEWALS_FROM = "09:00";

/**
 * The `documents-renewals` job's first step (research R4; AC-4.1, AC-4.3):
 * in each house where it's 09:00 or later, house time, every live document
 * whose window has started and that has no task for its expiry date gets
 * one, with no actor. It catches up after missed runs, and a second run
 * creates nothing (`ensureRenewal`'s lock and `renewal_for`). Full access
 * (the job's own transaction).
 */
export async function createDueRenewals(
  tx: Transaction,
  now: Date = new Date(),
): Promise<{ created: number }> {
  let created = 0;
  for (const house of await listHousesForJobs(tx)) {
    const here = localDayAndTime(now, house.timeZone);
    if (here.time < RENEWALS_FROM) continue;
    // Its window has started: expiry date − lead days ≤ today (`isInsideWindow`).
    const candidates = await tx
      .selectFrom("documents.documents")
      .select(["id", sql<string>`expires_on::text`.as("expires_on"), "lead_days"])
      .where("house_id", "=", house.id)
      .where("deleted_at", "is", null)
      .where(sql<boolean>`renewal_for is distinct from expires_on`)
      .where(sql<boolean>`expires_on - lead_days <= ${here.day}::date`)
      .orderBy("expires_on")
      .execute();
    for (const document of candidates) {
      if (await ensureRenewal(tx, house, document.id, null, now)) created += 1;
    }
  }
  return { created };
}

/** What "Renewal coming up" needs of a document. */
export type ComingUpDocument = {
  name: string;
  type: DocumentType;
  memberId: string | null;
  carLabel: string | null;
  expiresOn: string;
};

/**
 * Sends "Renewal coming up" about a renewal task (research R5, R6): its
 * name and kind, expiry date and owner (a member's name or the car), never
 * the notes or the file (AC-8.3); "I'll take it" and the snoozes that still
 * fit before the expiry date (AC-9.5); opening the task (AC-9.1).
 */
export async function sendComingUp(
  tx: Transaction,
  notice: {
    house: RenewalHouse;
    document: ComingUpDocument;
    taskId: string;
    recipients: string[];
    actorId: string | null;
    dedupeKey: string;
    now: Date;
  },
): Promise<number> {
  const { house, document, taskId, now } = notice;
  const owner = document.memberId
    ? ((await getMemberNames(tx, [document.memberId])).get(document.memberId)?.name ?? null)
    : document.carLabel;
  const snoozes: NotificationAction[] = snoozesThatFit(now, document.expiresOn, house.timeZone).map(
    (days) => (days === 1 ? "snooze_day" : "snooze_week"),
  );
  return enqueue(
    tx,
    {
      houseId: house.id,
      recipients: notice.recipients,
      actorMemberId: notice.actorId,
      type: "renewal_coming_up",
      subject: { type: "task", id: taskId },
      params: {
        name: document.name,
        kind: renewalKindFor(document.type),
        expiresOn: document.expiresOn,
        owner,
      },
      link: `/tasks/${taskId}`,
      actions: ["take", ...snoozes],
      dedupeKey: notice.dedupeKey,
    },
    now,
  );
}

/**
 * "Renewed until?" (research R9; AC-5.1, AC-5.3): the document's new expiry
 * date, after its renewal task was marked done, or later from the document
 * ("Renewed? Enter the new expiry date"). Refuses `date-not-later` for a date
 * on or before the current one, and `changed` while its renewal task is still
 * on (the date is then changed on the document, AC-5.4). The next renewal
 * task comes when the new window starts, or at once when the new date is
 * already inside it.
 */
export async function recordRenewal(
  tx: Transaction,
  id: unknown,
  newExpiresOn: unknown,
): Promise<void> {
  const { member, house } = await requireMember(tx);
  const documentId = idSchema.safeParse(id);
  if (!documentId.success || typeof newExpiresOn !== "string" || !isDay(newExpiresOn)) {
    throw new DocumentError("invalid");
  }
  const document = await lockDocument(tx, house.id, documentId.data);
  if (newExpiresOn <= document.expiresOn) throw new DocumentError("date-not-later");
  // While its renewal task is still on, the date is changed on the document instead (AC-5.4).
  if (await isStillOn(tx, house.id, document.renewalTaskId)) throw new DocumentError("changed");
  await tx
    .updateTable("documents.documents")
    .set({ expires_on: newExpiresOn })
    .where("id", "=", document.id)
    .execute();
  await ensureRenewal(tx, house, document.id, member.id);
}

/**
 * "Create the renewal task again" (AC-5.6), after its renewal task was
 * cancelled or deleted: forgets that a task was made for this expiry date,
 * then makes one as a save would. Refuses `changed` while its renewal task
 * is still on (open, asked or taken) or already done.
 */
export async function recreateRenewal(tx: Transaction, id: unknown): Promise<void> {
  const { member, house } = await requireMember(tx);
  const documentId = idSchema.safeParse(id);
  if (!documentId.success) throw new DocumentError("invalid");
  const document = await lockDocument(tx, house.id, documentId.data);
  const task = document.renewalTaskId
    ? (await getRenewalTasks(tx, house.id, [document.renewalTaskId])).get(document.renewalTaskId)
    : undefined;
  if (task && !task.deleted && task.status !== "cancelled") throw new DocumentError("changed");
  await tx
    .updateTable("documents.documents")
    .set({ renewal_for: null })
    .where("id", "=", document.id)
    .execute();
  await ensureRenewal(tx, house, document.id, member.id);
}

/** Whether a renewal task is still on: open, asked or taken, and not deleted. */
async function isStillOn(
  tx: Transaction,
  houseId: string,
  taskId: string | null,
): Promise<boolean> {
  if (!taskId) return false;
  const task = (await getRenewalTasks(tx, houseId, [taskId])).get(taskId);
  return (
    task !== undefined && !task.deleted && task.status !== "done" && task.status !== "cancelled"
  );
}

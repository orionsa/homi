import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { localDayAndTime } from "@/lib/zoned-time";
import { listHousesForJobs } from "@/modules/identity";
import { getRenewalTasks, type RenewalTaskState } from "@/modules/tasks";

import { requireMember } from "../current";
import { DocumentError } from "../errors";
import { SNOOZE_DAYS, snoozesThatFit, snoozeTime, type SnoozeDays } from "../rules/renewal-state";
import { idSchema, type DocumentType } from "../schemas";
import { RENEWALS_FROM, sendComingUp } from "./renewals";

/** A renewal task "Renewal coming up" still applies to: open, nobody on it, not deleted. */
const stillOpen = (task: RenewalTaskState | undefined): boolean =>
  task !== undefined && !task.deleted && task.status === "open" && task.assignee === null;

type SnoozedDocument = {
  id: string;
  name: string;
  type: DocumentType;
  member_id: string | null;
  car_label: string | null;
  expires_on: string;
};

/** The live document whose current renewal task this is, or undefined. */
async function documentOfTask(
  tx: Transaction,
  houseId: string,
  taskId: string,
): Promise<SnoozedDocument | undefined> {
  return tx
    .selectFrom("documents.documents")
    .select([
      "id",
      "name",
      sql<DocumentType>`type`.as("type"),
      "member_id",
      "car_label",
      sql<string>`expires_on::text`.as("expires_on"),
    ])
    .where("house_id", "=", houseId)
    .where("renewal_task_id", "=", taskId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
}

/**
 * The snoozes a "Renewal coming up" about this task still offers (AC-9.5;
 * the notification list's buttons): none unless it's the current renewal
 * task of a live document of the caller's house, open with nobody on it;
 * and only those that come back before the expiry date.
 */
export async function snoozesOffered(
  tx: Transaction,
  taskId: unknown,
  now: Date = new Date(),
): Promise<SnoozeDays[]> {
  const { house } = await requireMember(tx);
  const task = idSchema.safeParse(taskId);
  if (!task.success) return [];
  const document = await documentOfTask(tx, house.id, task.data);
  if (!document) return [];
  const state = (await getRenewalTasks(tx, house.id, [task.data])).get(task.data);
  if (!stillOpen(state)) return [];
  return snoozesThatFit(now, document.expires_on, house.timeZone);
}

/**
 * "Remind me tomorrow" or "Remind me in a week" on "Renewal coming up"
 * (research R6; contracts/documents-module.md): brings it back to the caller
 * only, at 09:00 house time 1 or 7 days from today. Replaces the caller's
 * waiting snooze for this task, so the latest tap counts.
 *
 * Refuses `changed` when it no longer applies: the task has been taken,
 * assigned, done, cancelled or deleted, or its document deleted (the action
 * layer then says who has it). Refuses `snooze-too-late` when it would come
 * back on or after the expiry date (AC-9.5).
 */
export async function snoozeRenewal(
  tx: Transaction,
  taskId: unknown,
  days: unknown,
  now: Date = new Date(),
): Promise<{ remindAt: Date }> {
  const { member, house } = await requireMember(tx);
  const task = idSchema.safeParse(taskId);
  const snooze = SNOOZE_DAYS.find((each) => each === days);
  if (!task.success || snooze === undefined) throw new DocumentError("invalid");
  const document = await documentOfTask(tx, house.id, task.data);
  if (!document) throw new DocumentError("changed");
  const state = (await getRenewalTasks(tx, house.id, [task.data])).get(task.data);
  if (!stillOpen(state)) throw new DocumentError("changed");
  if (!snoozesThatFit(now, document.expires_on, house.timeZone).includes(snooze)) {
    throw new DocumentError("snooze-too-late");
  }

  const remindAt = snoozeTime(now, house.timeZone, snooze as SnoozeDays);
  await tx
    .updateTable("documents.renewal_snoozes")
    .set({ deleted_at: now, deleted_by: member.id })
    .where("member_id", "=", member.id)
    .where("task_id", "=", task.data)
    .where("sent_at", "is", null)
    .where("deleted_at", "is", null)
    .execute();
  await tx
    .insertInto("documents.renewal_snoozes")
    .values({
      house_id: house.id,
      member_id: member.id,
      document_id: document.id,
      task_id: task.data,
      remind_at: remindAt,
    })
    .execute();
  return { remindAt };
}

/**
 * The `documents-renewals` job's second step (research R6; AC-9.3, AC-9.4):
 * each snooze whose time has come is sent again, to the one who snoozed
 * only, as a new "Renewal coming up" with the buttons that still fit, if it
 * still applies. Every due snooze is then marked handled (`sent_at`), sent
 * or not, so it's never sent twice. Full access (the job's own transaction).
 */
export async function sendDueSnoozes(
  tx: Transaction,
  now: Date = new Date(),
): Promise<{ sent: number }> {
  let sent = 0;
  for (const house of await listHousesForJobs(tx)) {
    if (localDayAndTime(now, house.timeZone).time < RENEWALS_FROM) continue;
    const due = await tx
      .selectFrom("documents.renewal_snoozes")
      .select(["id", "member_id", "task_id"])
      .where("house_id", "=", house.id)
      .where("sent_at", "is", null)
      .where("deleted_at", "is", null)
      .where("remind_at", "<=", now)
      .orderBy("remind_at")
      .forUpdate()
      .execute();
    if (due.length === 0) continue;
    const tasks = await getRenewalTasks(
      tx,
      house.id,
      due.map((snooze) => snooze.task_id),
    );
    for (const snooze of due) {
      const document = await documentOfTask(tx, house.id, snooze.task_id);
      if (document && stillOpen(tasks.get(snooze.task_id))) {
        sent += await sendComingUp(tx, {
          house,
          document: {
            name: document.name,
            type: document.type,
            memberId: document.member_id,
            carLabel: document.car_label,
            expiresOn: document.expires_on,
          },
          taskId: snooze.task_id,
          recipients: [snooze.member_id],
          actorId: null,
          dedupeKey: `renewal:${snooze.task_id}:snooze:${snooze.id}`,
          now,
        });
      }
      await tx
        .updateTable("documents.renewal_snoozes")
        .set({ sent_at: now })
        .where("id", "=", snooze.id)
        .execute();
    }
  }
  return { sent };
}

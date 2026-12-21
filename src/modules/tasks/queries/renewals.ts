import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import type { Day } from "@/lib/months";

import { idSchema, type TaskStatus } from "../schemas";
import { asDate, peopleOf, type TaskPerson } from "./task-rows";

/**
 * What documents read about their renewal tasks (spec 010, research R2;
 * contracts/documents-module.md). A document never stores its task's
 * state: it asks for it here whenever it's shown, so whatever happened to
 * the task (done from a notification, cancelled, deleted), the document
 * shows it.
 */

/** One renewal task's state, as a document shows it. */
export type RenewalTaskState = {
  id: string;
  status: TaskStatus;
  /** Who has it, while it's waiting or accepted. */
  assignee: TaskPerson | null;
  doneBy: TaskPerson | null;
  doneAt: Date | null;
  deleted: boolean;
  /** Who cancelled it, or deleted it (a deleted task counts as cancelled, research R2). */
  cancelledBy: TaskPerson | null;
};

/** A document's renewal that was done. */
export type RenewalHistoryEntry = {
  taskId: string;
  /** The expiry date it renewed (the task's due date). */
  dueOn: Day | null;
  doneBy: TaskPerson | null;
  doneAt: Date;
};

const idsSchema = idSchema.array().max(500);

/**
 * The state of each of these renewal tasks of the house, by id, deleted
 * ones included (a deleted task counts as cancelled, research R2). Ids that
 * aren't the house's renewal tasks are left out. Names come through
 * identity, so they're only filled in a member's transaction.
 */
export async function getRenewalTasks(
  tx: Transaction,
  houseId: string,
  taskIds: readonly string[],
): Promise<Map<string, RenewalTaskState>> {
  const house = idSchema.parse(houseId);
  const ids = idsSchema.parse([...new Set(taskIds)]);
  const states = new Map<string, RenewalTaskState>();
  if (ids.length === 0) return states;
  const rows = await tx
    .selectFrom("tasks.tasks")
    .select([
      "id",
      "status",
      "assignee_id",
      "done_by",
      "done_at",
      "cancelled_by",
      "deleted_at",
      "deleted_by",
    ])
    .where("house_id", "=", house)
    .where("id", "in", ids)
    .where("renewal_document_id", "is not", null)
    .execute();
  const person = await peopleOf(
    tx,
    rows.flatMap((row) => [row.assignee_id, row.done_by, row.cancelled_by, row.deleted_by]),
  );
  for (const row of rows) {
    states.set(row.id, {
      id: row.id,
      status: row.status as TaskStatus,
      assignee: person(row.assignee_id),
      doneBy: person(row.done_by),
      doneAt: asDate(row.done_at),
      deleted: row.deleted_at !== null,
      cancelledBy: person(row.deleted_at !== null ? row.deleted_by : row.cancelled_by),
    });
  }
  return states;
}

/**
 * A document's past renewals (AC-3.5): its renewal tasks that are done and
 * not deleted, newest first.
 */
export async function listRenewalHistory(
  tx: Transaction,
  houseId: string,
  documentId: string,
): Promise<RenewalHistoryEntry[]> {
  const house = idSchema.parse(houseId);
  const document = z.uuid().parse(documentId);
  const rows = await tx
    .selectFrom("tasks.tasks")
    .select(["id", sql<string | null>`due_on::text`.as("due_on"), "done_by", "done_at"])
    .where("house_id", "=", house)
    .where("renewal_document_id", "=", document)
    .where("status", "=", "done")
    .where("deleted_at", "is", null)
    .orderBy("done_at", "desc")
    .orderBy("id")
    .execute();
  const person = await peopleOf(
    tx,
    rows.map((row) => row.done_by),
  );
  return rows.map((row) => ({
    taskId: row.id,
    dueOn: row.due_on,
    doneBy: person(row.done_by),
    doneAt: asDate(row.done_at!),
  }));
}

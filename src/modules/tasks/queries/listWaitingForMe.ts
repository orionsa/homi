import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { selectTaskColumns, toSummaries, type TaskSummary } from "./task-rows";

/**
 * "Waiting for my answer" (spec 007, AC-2.2): the tasks someone else
 * assigned to the caller that they haven't accepted or declined yet,
 * soonest due first, as in the other lists.
 */
export async function listWaitingForMe(tx: Transaction): Promise<TaskSummary[]> {
  const { member, house } = await requireMember(tx);
  const rows = await selectTaskColumns(tx.selectFrom("tasks.tasks"))
    .where("tasks.tasks.house_id", "=", house.id)
    .where("tasks.tasks.deleted_at", "is", null)
    .where("tasks.tasks.status", "=", "waiting")
    .where("tasks.tasks.assignee_id", "=", member.id)
    .where(sql<boolean>`tasks.tasks.assigned_by is distinct from ${member.id}`)
    .orderBy(
      sql`coalesce(tasks.tasks.starts_at, tasks.tasks.due_on::timestamp at time zone ${house.timeZone})`,
      (order) => order.asc().nullsLast(),
    )
    .orderBy("tasks.tasks.created_at", "desc")
    .orderBy("tasks.tasks.id")
    .execute();
  return toSummaries(tx, house.timeZone, rows);
}

/**
 * How many tasks wait for the caller's answer: the number next to Tasks in
 * the menu (AC-2.2). Only tasks someone else assigned count, so nothing the
 * person did themself shows as news (AC-2.8).
 */
export async function countWaitingForMe(tx: Transaction): Promise<number> {
  const { member, house } = await requireMember(tx);
  const row = await tx
    .selectFrom("tasks.tasks")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .where("status", "=", "waiting")
    .where("assignee_id", "=", member.id)
    .where(sql<boolean>`assigned_by is distinct from ${member.id}`)
    .executeTakeFirstOrThrow();
  return Number(row.count);
}

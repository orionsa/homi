import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { taskViewSchema } from "../schemas";
import { selectTaskColumns, toSummaries, type TaskSummary } from "./task-rows";

/** How many "Done" shows at a time (research R6). */
export const DONE_PAGE_SIZE = 50;

/**
 * One tab of tasks (spec 007; contracts/routes.md `/tasks`; research R6):
 *
 * - `mine`: the caller's accepted tasks (AC-1.3, AC-1.4);
 * - `open`: the open pool, tasks with no assignee (AC-1.2);
 * - `done`: done and cancelled tasks, newest first (AC-1.6, AC-1.8).
 *
 * Deleted tasks are in none (AC-1.10). The open lists come soonest due
 * first: an appointment's start, or a to-do's due date at the start of that
 * day in the house's time zone; undated to-dos last, newest first.
 */
export async function listTasks(tx: Transaction, view: unknown): Promise<TaskSummary[]> {
  const { member, house } = await requireMember(tx);
  const tab = taskViewSchema.parse(view);
  let query = selectTaskColumns(tx.selectFrom("tasks.tasks"))
    .where("tasks.tasks.house_id", "=", house.id)
    .where("tasks.tasks.deleted_at", "is", null);

  if (tab === "done") {
    query = query
      .where("tasks.tasks.status", "in", ["done", "cancelled"])
      .orderBy(sql`coalesce(tasks.tasks.done_at, tasks.tasks.cancelled_at)`, "desc")
      .orderBy("tasks.tasks.id")
      .limit(DONE_PAGE_SIZE);
  } else {
    query =
      tab === "mine"
        ? query
            .where("tasks.tasks.status", "=", "accepted")
            .where("tasks.tasks.assignee_id", "=", member.id)
        : query.where("tasks.tasks.status", "=", "open");
    query = query
      .orderBy(
        sql`coalesce(tasks.tasks.starts_at, tasks.tasks.due_on::timestamp at time zone ${house.timeZone})`,
        (order) => order.asc().nullsLast(),
      )
      .orderBy("tasks.tasks.created_at", "desc")
      .orderBy("tasks.tasks.id");
  }
  return toSummaries(tx, house.timeZone, await query.execute());
}

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { taskFiltersSchema, taskViewSchema, VIEW_STATUSES } from "../schemas";
import { selectTaskColumns, toSummaries, type TaskSummary } from "./task-rows";

/** How many "Done" shows at a time (research R6). */
export const DONE_PAGE_SIZE = 50;

/** When a task was finished, done or cancelled: "Done"'s order. */
const finishedAt = sql`coalesce(tasks.tasks.done_at, tasks.tasks.cancelled_at)`;

/**
 * One tab of tasks (spec 007; contracts/routes.md `/tasks`; research R6):
 *
 * - `mine`: the caller's accepted tasks (AC-1.3, AC-1.4);
 * - `open`: the open pool, tasks with no assignee (AC-1.2);
 * - `all`: every task not done or cancelled (AC-4.1);
 * - `done`: done and cancelled tasks, newest first, 50 at a time; `before`
 *   gives the page after the one that ended with that task (AC-1.6, AC-1.8).
 *
 * Deleted tasks are in none (AC-1.10). "All tasks" and "Done" take filters
 * by assignee, for whom, status and type, all combined (AC-4.3); the other
 * tabs ignore them. The open lists come soonest due first (AC-4.2): an
 * appointment's start, or a to-do's due date at the start of that day in
 * the house's time zone; undated to-dos last, newest first.
 */
export async function listTasks(
  tx: Transaction,
  view: unknown,
  filtersInput: unknown = {},
): Promise<TaskSummary[]> {
  const { member, house } = await requireMember(tx);
  const tab = taskViewSchema.parse(view);
  const filters = tab === "all" || tab === "done" ? taskFiltersSchema.parse(filtersInput) : {};
  let query = selectTaskColumns(tx.selectFrom("tasks.tasks"))
    .where("tasks.tasks.house_id", "=", house.id)
    .where("tasks.tasks.deleted_at", "is", null)
    .where("tasks.tasks.status", "in", [...VIEW_STATUSES[tab]]);

  if (tab === "mine") query = query.where("tasks.tasks.assignee_id", "=", member.id);
  if (filters.assignee) query = query.where("tasks.tasks.assignee_id", "=", filters.assignee);
  if (filters.status) query = query.where("tasks.tasks.status", "=", filters.status);
  if (filters.type) query = query.where("tasks.tasks.type", "=", filters.type);
  if (filters.for) {
    const forWhom = filters.for;
    query = query.where((eb) =>
      eb.exists(
        eb
          .selectFrom("tasks.task_for_whom")
          .select("tasks.task_for_whom.task_id")
          .whereRef("tasks.task_for_whom.task_id", "=", "tasks.tasks.id")
          .where("tasks.task_for_whom.member_id", "=", forWhom)
          .where("tasks.task_for_whom.deleted_at", "is", null),
      ),
    );
  }

  if (tab === "done") {
    // The page after the one that ended with `before`. If that task is no longer
    // done or cancelled (put back meanwhile), start again from the newest.
    const before = filters.before
      ? await tx
          .selectFrom("tasks.tasks")
          .select(["id", sql<Date>`coalesce(done_at, cancelled_at)`.as("finished_at")])
          .where("id", "=", filters.before)
          .where("house_id", "=", house.id)
          .where("status", "in", ["done", "cancelled"])
          .executeTakeFirst()
      : undefined;
    if (before) {
      query = query.where(
        sql<boolean>`(${finishedAt}, tasks.tasks.id) < (${before.finished_at}::timestamptz, ${before.id}::uuid)`,
      );
    }
    query = query
      .orderBy(finishedAt, "desc")
      .orderBy("tasks.tasks.id", "desc")
      .limit(DONE_PAGE_SIZE);
  } else {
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

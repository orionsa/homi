import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { TaskError } from "../errors";
import { addDays } from "../rules/calendar-layout";
import { idSchema, seriesScopeSchema } from "../schemas";
import { makeOccurrences, OCCURRENCES_AHEAD_DAYS, readSeries } from "../series";
import { asksForScope, deleteFromNow, isOccurrence } from "./series-changes";
import { notifyAskedInSeries, withdrawAll } from "../notify";
import { lockTask } from "./task-store";

/**
 * Deletes a task (spec 007, AC-1.10): a soft delete, so it leaves every list
 * at once and can be restored unchanged ("Undo", or "Deleted").
 *
 * An occurrence of a repeating task needs a scope (AC-9.7;
 * `series-scope-needed` without it): "one" deletes only it, and it stays
 * deleted (the daily job won't make that date again); "later" deletes it and
 * every later one not Done or Cancelled, as one item (series-changes.ts).
 */
export async function deleteTask(tx: Transaction, id: string, scope?: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const seriesScope = scope === undefined ? undefined : seriesScopeSchema.parse(scope);
  const task = await lockTask(tx, house.id, taskId);
  if (isOccurrence(task) && (await asksForScope(tx, house.id, task))) {
    if (seriesScope === undefined) throw new TaskError("series-scope-needed");
    if (seriesScope === "later") {
      await deleteFromNow(tx, house.id, task);
      return;
    }
  }
  await tx
    .updateTable("tasks.tasks")
    // An occurrence deleted on its own is marked, so its date isn't made again.
    .set({ deleted_at: sql`now()`, ...(isOccurrence(task) ? { detached: true } : {}) })
    .where("id", "=", taskId)
    .execute();
  // Spec 008 (R5): nothing about it applies any more.
  await withdrawAll(tx, [taskId]);
}

/**
 * Brings back what was deleted together (spec 007, AC-1.10, AC-9.7): a task
 * exactly as it was; for an occurrence deleted "from now on", its series and
 * every occurrence deleted with it, so the series goes on. An occurrence
 * that was replaced by "from now on" with new dates can't be restored
 * (`not-found`): nobody deleted it, and its date belongs to the new series.
 */
export async function restoreTask(tx: Transaction, id: string): Promise<void> {
  const { house, member } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const task = await lockTask(tx, house.id, taskId, { deleted: true });
  if (!task.seriesId) {
    await restoreRow(tx, taskId);
    return;
  }
  const deleted = await tx
    .selectFrom("tasks.tasks as task")
    .innerJoin("tasks.series as series", "series.id", "task.series_id")
    .select("series.id as series_id")
    .select(sql<boolean>`coalesce(series.deleted_at = task.deleted_at, false)`.as("together"))
    .where("task.id", "=", taskId)
    .executeTakeFirstOrThrow();
  if (deleted.together) {
    // Compared in the database: its times are finer than JavaScript's.
    await tx
      .updateTable("tasks.tasks")
      .set({ deleted_at: null })
      .where("house_id", "=", house.id)
      .where("series_id", "=", deleted.series_id)
      .where(
        sql<boolean>`deleted_at = (select s.deleted_at from tasks.series s where s.id = ${deleted.series_id})`,
      )
      .execute();
    await tx
      .updateTable("tasks.series")
      .set({ deleted_at: null })
      .where("id", "=", deleted.series_id)
      .execute();
    // Dates the delete replaced (a series split off later) are made again now, not by tomorrow's job.
    const series = (await readSeries(tx, house.id, deleted.series_id))!;
    const today = todayIn(house.timeZone);
    const from = series.starts_on > today ? series.starts_on : today;
    await makeOccurrences(
      tx,
      house.id,
      house.timeZone,
      series,
      from,
      addDays(today, OCCURRENCES_AHEAD_DAYS),
    );
    await notifyAskedInSeries(tx, house.id, deleted.series_id, member.id);
    return;
  }
  if (!task.detached) throw new TaskError("not-found");
  await restoreRow(tx, taskId);
}

async function restoreRow(tx: Transaction, taskId: string): Promise<void> {
  await tx.updateTable("tasks.tasks").set({ deleted_at: null }).where("id", "=", taskId).execute();
}

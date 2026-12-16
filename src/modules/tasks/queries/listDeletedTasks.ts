import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { asDate, peopleOf, type TaskPerson } from "./task-rows";

/** A deleted task, for "Deleted" (AC-1.10, AC-9.7). */
export type DeletedTask = {
  /** The task to restore: for a series deleted "from now on", its first deleted occurrence. */
  id: string;
  title: string;
  deletedAt: Date;
  deletedBy: TaskPerson | null;
  /**
   * How many occurrences come back with it: more than 1 for a repeating
   * task deleted "from now on", which is one item (AC-9.7).
   */
  count: number;
  /** Whether it's (part of) a repeating task. */
  repeating: boolean;
};

/**
 * The house's deleted tasks, newest first (contracts/routes.md
 * `/tasks/deleted`). A repeating task deleted "from now on" is one item for
 * all the occurrences deleted with it. Occurrences replaced when "from now
 * on" changed the dates aren't listed: nobody deleted them.
 */
export async function listDeletedTasks(tx: Transaction): Promise<DeletedTask[]> {
  const { house } = await requireMember(tx);
  const rows = await tx
    .selectFrom("tasks.tasks as task")
    .leftJoin("tasks.series as series", "series.id", "task.series_id")
    .select([
      "task.id",
      "task.title",
      "task.deleted_at",
      "task.deleted_by",
      "task.series_id",
      sql<boolean>`coalesce(series.deleted_at = task.deleted_at, false)`.as("together"),
    ])
    .where("task.house_id", "=", house.id)
    .where("task.deleted_at", "is not", null)
    .where((eb) =>
      eb.or([
        eb("task.series_id", "is", null),
        eb("task.detached", "=", true),
        sql<boolean>`series.deleted_at = task.deleted_at`,
      ]),
    )
    .orderBy("task.deleted_at", "desc")
    .orderBy("task.occurs_on")
    .orderBy("task.id")
    .limit(500)
    .execute();

  // One item per series deleted "from now on": its earliest occurrence, and how many.
  const items: (typeof rows)[number][] = [];
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.together && row.series_id) {
      const seen = counts.get(row.series_id);
      counts.set(row.series_id, (seen ?? 0) + 1);
      if (seen !== undefined) continue;
    }
    items.push(row);
  }
  const shown = items.slice(0, 200);
  const person = await peopleOf(
    tx,
    shown.map((row) => row.deleted_by),
  );
  return shown.map((row) => ({
    id: row.id,
    title: row.title,
    deletedAt: asDate(row.deleted_at!),
    deletedBy: person(row.deleted_by),
    count: row.together && row.series_id ? counts.get(row.series_id)! : 1,
    repeating: row.series_id !== null,
  }));
}

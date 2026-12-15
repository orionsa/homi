import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { asDate, peopleOf, type TaskPerson } from "./task-rows";

/** A deleted task, for "Deleted" (AC-1.10). */
export type DeletedTask = {
  id: string;
  title: string;
  deletedAt: Date;
  deletedBy: TaskPerson | null;
};

/** The house's deleted tasks, newest first (contracts/routes.md `/tasks/deleted`). */
export async function listDeletedTasks(tx: Transaction): Promise<DeletedTask[]> {
  const { house } = await requireMember(tx);
  const rows = await tx
    .selectFrom("tasks.tasks")
    .select(["id", "title", "deleted_at", "deleted_by"])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is not", null)
    .orderBy("deleted_at", "desc")
    .orderBy("id")
    .limit(200)
    .execute();
  const person = await peopleOf(
    tx,
    rows.map((row) => row.deleted_by),
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    deletedAt: asDate(row.deleted_at!),
    deletedBy: person(row.deleted_by),
  }));
}

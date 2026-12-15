import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { asDate, peopleOf, type TaskPerson } from "./task-rows";

/** A deleted event, for "Deleted" in Events (AC-6.6). */
export type DeletedEvent = {
  id: string;
  title: string;
  deletedAt: Date;
  deletedBy: TaskPerson | null;
};

/** The house's deleted events, newest first (contracts/routes.md `/events/deleted`). */
export async function listDeletedEvents(tx: Transaction): Promise<DeletedEvent[]> {
  const { house } = await requireMember(tx);
  const rows = await tx
    .selectFrom("tasks.events")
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

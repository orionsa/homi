import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";
import { lockTask } from "./task-store";

/**
 * Deletes a task (spec 007, AC-1.10): a soft delete, so it leaves every list
 * at once and can be restored unchanged ("Undo", or "Deleted").
 */
export async function deleteTask(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  await lockTask(tx, house.id, taskId);
  await tx
    .updateTable("tasks.tasks")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", taskId)
    .execute();
}

/** Brings a deleted task back exactly as it was (spec 007, AC-1.10). */
export async function restoreTask(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  await lockTask(tx, house.id, taskId, { deleted: true });
  await tx.updateTable("tasks.tasks").set({ deleted_at: null }).where("id", "=", taskId).execute();
}

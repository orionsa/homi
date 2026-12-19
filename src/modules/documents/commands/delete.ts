import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { cancelRenewalTask } from "@/modules/tasks";

import { requireMember } from "../current";
import { DocumentError } from "../errors";
import { idSchema } from "../schemas";
import { lockDocument } from "./document-store";
import { ensureRenewal } from "./renewals";

function documentIdFrom(id: unknown): string {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new DocumentError("invalid");
  return parsed.data;
}

/**
 * Deletes a document (soft delete, so it can be restored) and cancels its
 * open renewal task in the same change (spec 010, AC-6.2). Its snoozes
 * stay unsent: the job skips a deleted document's.
 */
export async function deleteDocument(tx: Transaction, id: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const document = await lockDocument(tx, house.id, documentIdFrom(id));
  await tx
    .updateTable("documents.documents")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", document.id)
    .execute();
  if (document.renewalTaskId) {
    await cancelRenewalTask(tx, { houseId: house.id, taskId: document.renewalTaskId });
  }
}

/**
 * Restores a deleted document (spec 010, AC-6.3). Its old task stays
 * cancelled; inside its window it gets a new renewal task at once.
 */
export async function restoreDocument(tx: Transaction, id: unknown): Promise<void> {
  const { member, house } = await requireMember(tx);
  const document = await lockDocument(tx, house.id, documentIdFrom(id), { deleted: true });
  await tx
    .updateTable("documents.documents")
    .set({ deleted_at: null, renewal_for: null })
    .where("id", "=", document.id)
    .execute();
  await ensureRenewal(tx, house, document.id, member.id);
}

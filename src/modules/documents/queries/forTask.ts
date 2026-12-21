import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { getBillLinks } from "@/modules/finance";

import { requireMember } from "../current";
import { idSchema } from "../schemas";

/** What a renewal task's page needs of its document (research R9). */
export type RenewalForTask = {
  documentId: string;
  /** Its expiry date now: "Renewed until?" must be later. */
  expiresOn: string;
  /** It has a live bill, so "Did this cost anything?" isn't asked (AC-5.2). */
  isLinkedToBill: boolean;
};

/**
 * The live document this task is the current renewal task of, in the
 * caller's house (contracts/documents-module.md, `getRenewalForTask`; AC-5.1,
 * AC-5.2). Null for a task that isn't one, an older renewal, or a deleted
 * document.
 */
export async function getRenewalForTask(
  tx: Transaction,
  taskId: unknown,
): Promise<RenewalForTask | null> {
  const { house } = await requireMember(tx);
  const task = idSchema.safeParse(taskId);
  if (!task.success) return null;
  const row = await tx
    .selectFrom("documents.documents")
    .select(["id", sql<string>`expires_on::text`.as("expires_on"), "recurring_expense_id"])
    .where("house_id", "=", house.id)
    .where("renewal_task_id", "=", task.data)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) return null;
  const bill = row.recurring_expense_id
    ? (await getBillLinks(tx, [row.recurring_expense_id])).get(row.recurring_expense_id)
    : undefined;
  return { documentId: row.id, expiresOn: row.expires_on, isLinkedToBill: bill?.live ?? false };
}

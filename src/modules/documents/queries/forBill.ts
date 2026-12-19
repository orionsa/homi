import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";

/** A document linked to a bill, for the bill's page (AC-1.7). */
export type BillDocument = { id: string; name: string };

/** The house's live documents linked to this bill, by name. */
export async function listForBill(tx: Transaction, billId: unknown): Promise<BillDocument[]> {
  const { house } = await requireMember(tx);
  const bill = idSchema.safeParse(billId);
  if (!bill.success) return [];
  const rows = await tx
    .selectFrom("documents.documents")
    .select(["id", "name"])
    .where("house_id", "=", house.id)
    .where("recurring_expense_id", "=", bill.data)
    .where("deleted_at", "is", null)
    .orderBy("name")
    .execute();
  return rows;
}

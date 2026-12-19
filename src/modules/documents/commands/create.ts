import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { DocumentError, refusalsAsDocumentErrors } from "../errors";
import { documentInputSchema } from "../schemas";
import { assertLiveBill, assertMemberOfHouse } from "./document-store";
import { ensureRenewal } from "./renewals";

/**
 * Adds a document (spec 010, AC-1.1, AC-1.3, AC-1.7–AC-1.9;
 * contracts/documents-module.md): its name, type and expiry date, whose it
 * is (a member of the house, kids included, or a car, or neither), notes,
 * its lead time (30 days unless given) and a live bill. Saved already
 * inside its window, or already expired, it gets its renewal task at once
 * (AC-4.2). The file is added separately, once it's uploaded (T013).
 *
 * @returns the new document's id
 */
export async function createDocument(tx: Transaction, input: unknown): Promise<string> {
  const { member, house } = await requireMember(tx);
  const parsed = documentInputSchema.safeParse(input);
  if (!parsed.success) throw new DocumentError("invalid");
  const document = parsed.data;
  await assertMemberOfHouse(tx, house.id, document.memberId);
  await assertLiveBill(tx, document.recurringExpenseId);
  const { id } = await refusalsAsDocumentErrors(() =>
    tx
      .insertInto("documents.documents")
      .values({
        house_id: house.id,
        name: document.name,
        type: document.type,
        member_id: document.memberId,
        car_label: document.carLabel,
        expires_on: document.expiresOn,
        lead_days: document.leadDays,
        notes: document.notes,
        recurring_expense_id: document.recurringExpenseId,
      })
      .returning("id")
      .executeTakeFirstOrThrow(),
  );
  await ensureRenewal(tx, house, id, member.id);
  return id;
}

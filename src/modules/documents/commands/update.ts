import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import { getRenewalTasks, syncRenewalTask } from "@/modules/tasks";

import { requireMember } from "../current";
import { DocumentError, refusalsAsDocumentErrors } from "../errors";
import { documentInputSchema, idSchema, isIdDocument } from "../schemas";
import { assertLiveBill, assertMemberOfHouse, lockDocument } from "./document-store";
import { ensureRenewal } from "./renewals";

const BEFORE_DONE: readonly string[] = ["open", "waiting", "accepted"];

/** When the form loaded the document: its `updated_at`, as an ISO time. */
const seenSchema = z.object({ seenUpdatedAt: z.coerce.date() });

/**
 * Saves a change to a document (spec 010, AC-6.1; contracts/documents-module.md).
 *
 * - Refuses `changed` when someone saved the document since the form loaded it.
 * - A change to an ID type clears its file in the same update (AC-2.3).
 * - Its open renewal task follows: new name, due date and for-whom (AC-4.6,
 *   research R3), and it now stands for the new expiry date, so no second
 *   task is made for it. (A new date past the window finishing the task
 *   comes with T019.)
 * - Then `ensureRenewal`: an earlier date or a longer lead time may put it
 *   inside its window now (edge cases).
 */
export async function updateDocument(tx: Transaction, id: unknown, input: unknown): Promise<void> {
  const { member, house } = await requireMember(tx);
  const documentId = idSchema.safeParse(id);
  const parsed = documentInputSchema.safeParse(input);
  const seen = seenSchema.safeParse(input);
  if (!documentId.success || !parsed.success || !seen.success) {
    throw new DocumentError("invalid");
  }
  const change = parsed.data;
  const current = await lockDocument(tx, house.id, documentId.data);
  if (current.updatedAt.getTime() !== seen.data.seenUpdatedAt.getTime()) {
    throw new DocumentError("changed");
  }
  await assertMemberOfHouse(tx, house.id, change.memberId, current.memberId);
  await assertLiveBill(tx, change.recurringExpenseId, current.recurringExpenseId);

  const task = current.renewalTaskId
    ? (await getRenewalTasks(tx, house.id, [current.renewalTaskId])).get(current.renewalTaskId)
    : undefined;
  const taskIsOpen = task !== undefined && !task.deleted && BEFORE_DONE.includes(task.status);

  await refusalsAsDocumentErrors(() =>
    tx
      .updateTable("documents.documents")
      .set({
        name: change.name,
        type: change.type,
        member_id: change.memberId,
        car_label: change.carLabel,
        expires_on: change.expiresOn,
        lead_days: change.leadDays,
        notes: change.notes,
        recurring_expense_id: change.recurringExpenseId,
        ...(isIdDocument(change.type) ? { file_path: null, file_name: null, file_size: null } : {}),
        ...(taskIsOpen ? { renewal_for: change.expiresOn } : {}),
      })
      .where("id", "=", current.id)
      .execute(),
  );
  if (taskIsOpen && current.renewalTaskId) {
    await syncRenewalTask(tx, {
      houseId: house.id,
      timeZone: house.timeZone,
      taskId: current.renewalTaskId,
      name: change.name,
      dueOn: change.expiresOn,
      forWhom: change.memberId,
    });
  }
  await ensureRenewal(tx, house, current.id, member.id);
}

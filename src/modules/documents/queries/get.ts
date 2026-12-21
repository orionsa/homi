import type { Transaction } from "@/lib/db/transaction";
import type { Day } from "@/lib/months";
import { getBillLinks, type BillLink } from "@/modules/finance";
import {
  listRenewalHistory,
  type RenewalHistoryEntry,
  type RenewalTaskState,
  type TaskPerson,
} from "@/modules/tasks";

import { requireMember } from "../current";
import { DocumentError } from "../errors";
import { idSchema } from "../schemas";
import { selectDocuments, toSummaries, type DocumentSummary } from "./list";

/** A document's page (AC-3.5; contracts/documents-module.md, `getDocument`). */
export type DocumentDetail = DocumentSummary & {
  memberId: string | null;
  carLabel: string | null;
  notes: string | null;
  /** The bill as saved, for the edit form, even when it isn't shown. */
  recurringExpenseId: string | null;
  /** The linked bill, only while it is live (AC-6.5). */
  bill: BillLink | null;
  /** Its file: its path in the `documents` bucket (served at `/document-files/<path>`), its name and size. */
  file: { path: string; name: string; size: number } | null;
  /** The expiry date its latest renewal task was made for. */
  renewalFor: Day | null;
  /** Its latest renewal task, unless deleted. */
  task: RenewalTaskState | null;
  /**
   * Who cancelled (or deleted) its latest renewal task, while the document
   * is `cancelled` (AC-5.6); null otherwise, or when not known.
   */
  cancelledBy: TaskPerson | null;
  /** Its renewals that were done, latest first. */
  history: RenewalHistoryEntry[];
  /** When it was last saved: the edit form sends it back (`seenUpdatedAt`). */
  updatedAt: Date;
};

/**
 * One of the house's live documents, with everything its page shows
 * (AC-3.5). A deleted document, or one of another house: `not-found`.
 */
export async function getDocument(
  tx: Transaction,
  id: unknown,
  now: Date = new Date(),
): Promise<DocumentDetail> {
  const { house } = await requireMember(tx);
  const documentId = idSchema.safeParse(id);
  if (!documentId.success) throw new DocumentError("not-found");
  const row = await selectDocuments(tx, house.id)
    .where("id", "=", documentId.data)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) throw new DocumentError("not-found");
  const {
    summaries: [summary],
    tasks,
  } = await toSummaries(tx, house, [row], now);
  const bill = row.recurring_expense_id
    ? (await getBillLinks(tx, [row.recurring_expense_id])).get(row.recurring_expense_id)
    : undefined;
  const task = row.renewal_task_id ? (tasks.get(row.renewal_task_id) ?? null) : null;
  return {
    ...summary!,
    memberId: row.member_id,
    carLabel: row.car_label,
    notes: row.notes,
    recurringExpenseId: row.recurring_expense_id,
    bill: bill?.live ? bill : null,
    file:
      row.file_path && row.file_name && row.file_size
        ? { path: row.file_path, name: row.file_name, size: row.file_size }
        : null,
    renewalFor: row.renewal_for,
    task: task && !task.deleted ? task : null,
    cancelledBy: summary!.state === "cancelled" ? (task?.cancelledBy ?? null) : null,
    history: await listRenewalHistory(tx, house.id, row.id),
    updatedAt: new Date(row.updated_at),
  };
}

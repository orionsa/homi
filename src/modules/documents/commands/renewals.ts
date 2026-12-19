import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { createRenewalTask } from "@/modules/tasks";

import { isInsideWindow } from "../rules/renewal-state";
import { renewalKindFor } from "../schemas";
import { lockDocument } from "./document-store";

/** The house, as renewals need it: which house, and its calendar. */
export type RenewalHouse = { id: string; timeZone: string };

/**
 * Creates a document's renewal task when one is due (research R2; AC-1.9,
 * AC-4.2, AC-4.3, AC-6.3): the document is live, today (in the house's
 * calendar) is inside its window or past its expiry date, and no task was
 * made for this expiry date yet (`renewal_for`).
 *
 * The row is locked first, and `renewal_for` is set in the same
 * transaction as the task, so two saves at once, or a save and the job,
 * create one task: the second finds `renewal_for` already set. Running it
 * twice creates nothing the second time.
 *
 * `actorId` is the adult whose save created it (null from the job); it's
 * for "Renewal coming up" (T016), which leaves them out.
 *
 * @returns the new task's id, or null when none was due
 */
export async function ensureRenewal(
  tx: Transaction,
  house: RenewalHouse,
  documentId: string,
  // Used from T016 on, for "Renewal coming up".
  _actorId: string | null,
  now: Date = new Date(),
): Promise<string | null> {
  const document = await lockDocument(tx, house.id, documentId);
  const today = todayIn(house.timeZone, now);
  if (!isInsideWindow(today, document)) return null;
  if (document.renewalFor === document.expiresOn) return null;
  const taskId = await createRenewalTask(tx, {
    houseId: house.id,
    timeZone: house.timeZone,
    documentId: document.id,
    kind: renewalKindFor(document.type),
    name: document.name,
    dueOn: document.expiresOn,
    forWhom: document.memberId,
  });
  await tx
    .updateTable("documents.documents")
    .set({ renewal_task_id: taskId, renewal_for: sql`expires_on` })
    .where("id", "=", document.id)
    .execute();
  return taskId;
}

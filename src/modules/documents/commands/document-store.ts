import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import type { Day } from "@/lib/months";
import { getBillLinks } from "@/modules/finance";
import { listActiveMemberIds } from "@/modules/identity";

import { DocumentError } from "../errors";
import type { DocumentType } from "../schemas";

/** One document row as the commands need it. */
export type LockedDocument = {
  id: string;
  name: string;
  type: DocumentType;
  memberId: string | null;
  carLabel: string | null;
  expiresOn: Day;
  leadDays: number;
  recurringExpenseId: string | null;
  renewalTaskId: string | null;
  renewalFor: Day | null;
  updatedAt: Date;
};

/**
 * Reads one of the house's documents and locks its row until the
 * transaction ends: two saves, or a save and the renewals job, take turns,
 * and the second sees what the first did (research R2). Not found, or
 * deleted when `deleted` isn't asked for (or live when it is): `not-found`.
 */
export async function lockDocument(
  tx: Transaction,
  houseId: string,
  id: string,
  options: { deleted?: boolean } = {},
): Promise<LockedDocument> {
  const row = await tx
    .selectFrom("documents.documents")
    .select([
      "id",
      "name",
      "type",
      "member_id",
      "car_label",
      sql<string>`expires_on::text`.as("expires_on"),
      "lead_days",
      "recurring_expense_id",
      "renewal_task_id",
      sql<string | null>`renewal_for::text`.as("renewal_for"),
      "updated_at",
      "deleted_at",
    ])
    .where("id", "=", id)
    .where("house_id", "=", houseId)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw new DocumentError("not-found");
  if ((row.deleted_at !== null) !== (options.deleted ?? false)) {
    throw new DocumentError("not-found");
  }
  return {
    id: row.id,
    name: row.name,
    type: row.type as DocumentType,
    memberId: row.member_id,
    carLabel: row.car_label,
    expiresOn: row.expires_on,
    leadDays: row.lead_days,
    recurringExpenseId: row.recurring_expense_id,
    renewalTaskId: row.renewal_task_id,
    renewalFor: row.renewal_for,
    updatedAt: new Date(row.updated_at),
  };
}

/**
 * Who a document is for must be an active member of the house, kids
 * included (AC-1.3). A member who has left stays on a document that
 * already names them (AC-8.4); only a newly chosen one is checked.
 */
export async function assertMemberOfHouse(
  tx: Transaction,
  houseId: string,
  memberId: string | null,
  current: string | null = null,
): Promise<void> {
  if (memberId === null || memberId === current) return;
  if (!(await listActiveMemberIds(tx, houseId)).has(memberId)) {
    throw new DocumentError("not-found");
  }
}

/**
 * A bill to link must be one of the house's live bills: not deleted, not
 * ended (AC-1.7; research R8). A bill the document is already linked to may
 * stay, even if it has ended since (it just isn't shown, AC-6.5).
 */
export async function assertLiveBill(
  tx: Transaction,
  billId: string | null,
  current: string | null = null,
): Promise<void> {
  if (billId === null || billId === current) return;
  const link = (await getBillLinks(tx, [billId])).get(billId);
  if (!link?.live) throw new DocumentError("bill-not-found");
}

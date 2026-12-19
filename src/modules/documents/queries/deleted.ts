import type { Transaction } from "@/lib/db/transaction";
import type { Day } from "@/lib/months";

import { requireMember } from "../current";
import type { DocumentType } from "../schemas";
import { ownersOf, selectDocuments, type DocumentOwner } from "./list";

/** One row of "Deleted documents" (AC-6.2). */
export type DeletedDocument = {
  id: string;
  name: string;
  type: DocumentType;
  expiresOn: Day;
  owner: DocumentOwner;
  deletedAt: Date;
};

/** The house's deleted documents, most recently deleted first, to restore. */
export async function listDeletedDocuments(tx: Transaction): Promise<DeletedDocument[]> {
  const { house } = await requireMember(tx);
  const rows = await selectDocuments(tx, house.id)
    .where("deleted_at", "is not", null)
    .orderBy("deleted_at", "desc")
    .orderBy("name")
    .execute();
  const owner = await ownersOf(tx, rows);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type as DocumentType,
    expiresOn: row.expires_on,
    owner: owner(row),
    deletedAt: new Date(row.deleted_at!),
  }));
}

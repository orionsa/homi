import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";

export type DeletedList = {
  id: string;
  kind: "recurring" | "quick";
  /** Null on an unnamed quick list ("Quick list" and its date). */
  name: string | null;
  createdAt: Date;
  deletedAt: Date;
};

/**
 * The house's deleted lists, recurring and quick, newest deletion first, for
 * "Deleted" in Shopping settings (spec 005, AC-3.6, AC-4.4).
 */
export async function listDeleted(tx: Transaction): Promise<DeletedList[]> {
  const { house } = await requireMember(tx);
  const rows = await tx
    .selectFrom("shopping.lists")
    .select(["id", "kind", "name", "created_at", "deleted_at"])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is not", null)
    .orderBy("deleted_at", "desc")
    .orderBy("id")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as DeletedList["kind"],
    name: row.name,
    createdAt: row.created_at,
    deletedAt: row.deleted_at!,
  }));
}

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import type { Day } from "@/lib/months";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { requireMember } from "../current";

/** The kinds of money records "Deleted" lists. Later tasks add bills, income, refunds, tags, categories. */
export type DeletedKind = "expense";

export type DeletedRecord = {
  kind: DeletedKind;
  id: string;
  /** The record's own words: an expense's description, or null to show its category. */
  label: string | null;
  categoryId: string | null;
  amount: number | null;
  /** The record's own date, for example the expense's. */
  date: Day | null;
  deletedAt: Date;
  deletedBy: MemberLabel | null;
};

/**
 * The house's deleted money records, newest first, with who deleted them and
 * when (spec 003, AC-1.7; research R10). Any adult can restore each one.
 */
export async function listDeleted(tx: Transaction): Promise<DeletedRecord[]> {
  const { house } = await requireMember(tx);
  const expenses = await tx
    .selectFrom("finance.expenses")
    .select([
      "id",
      "description",
      "category_id",
      "amount",
      sql<string>`paid_on::text`.as("paid_on"),
      "deleted_at",
      "deleted_by",
    ])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is not", null)
    .orderBy("deleted_at", "desc")
    .limit(200)
    .execute();

  const all = expenses.map((row) => ({
    kind: "expense" as const,
    id: row.id,
    label: row.description,
    categoryId: row.category_id,
    amount: toAgorot(row.amount),
    date: row.paid_on,
    deletedAt: row.deleted_at!,
    deletedById: row.deleted_by,
  }));
  const labels = await getMemberLabels(
    tx,
    all.flatMap((record) => (record.deletedById ? [record.deletedById] : [])),
  );
  return all
    .sort((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime())
    .map(({ deletedById, ...record }) => ({
      ...record,
      deletedBy: deletedById ? (labels.get(deletedById) ?? null) : null,
    }));
}

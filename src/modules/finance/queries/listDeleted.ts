import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import type { Day } from "@/lib/months";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { requireMember } from "../current";

/**
 * The kinds of money records "Deleted" lists. `period` is a skipped payment
 * of a bill; its id is "<billId>/<YYYY-MM>". Later tasks add income,
 * refunds, tags and categories.
 */
export const DELETED_KINDS = ["expense", "bill", "period"] as const;
export type DeletedKind = (typeof DELETED_KINDS)[number];

export type DeletedRecord = {
  kind: DeletedKind;
  id: string;
  /** The record's own words: a description or a name, or null to show its category. */
  label: string | null;
  categoryId: string | null;
  amount: number | null;
  /** The record's own date: an expense's date, a skipped payment's due month's first day. */
  date: Day | null;
  deletedAt: Date;
  deletedBy: MemberLabel | null;
};

type Row = Omit<DeletedRecord, "deletedBy"> & { deletedById: string | null };

/**
 * The house's deleted money records, newest first, with who deleted them and
 * when (spec 003, AC-1.7, AC-3.10; research R10). Any adult can restore
 * each one.
 */
export async function listDeleted(tx: Transaction): Promise<DeletedRecord[]> {
  const { house } = await requireMember(tx);
  const rows: Row[] = [];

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
  for (const row of expenses) {
    rows.push({
      kind: "expense",
      id: row.id,
      label: row.description,
      categoryId: row.category_id,
      amount: toAgorot(row.amount),
      date: row.paid_on,
      deletedAt: row.deleted_at!,
      deletedById: row.deleted_by,
    });
  }

  const bills = await tx
    .selectFrom("finance.recurring_expenses")
    .select(["id", "name", "deleted_at", "deleted_by"])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is not", null)
    .orderBy("deleted_at", "desc")
    .limit(200)
    .execute();
  for (const row of bills) {
    rows.push({
      kind: "bill",
      id: row.id,
      label: row.name,
      categoryId: null,
      amount: null,
      date: null,
      deletedAt: row.deleted_at!,
      deletedById: row.deleted_by,
    });
  }

  // Skipped payments of bills that aren't deleted themselves.
  const periods = await tx
    .selectFrom("finance.recurring_periods as p")
    .innerJoin("finance.recurring_expenses as b", "b.id", "p.recurring_expense_id")
    .select([
      "p.recurring_expense_id",
      sql<string>`to_char(p.due_month, 'YYYY-MM')`.as("due_month"),
      sql<string>`p.due_month::text`.as("due_day"),
      "b.name",
      "p.deleted_at",
      "p.deleted_by",
    ])
    .where("p.house_id", "=", house.id)
    .where("p.deleted_at", "is not", null)
    .where("b.deleted_at", "is", null)
    .orderBy("p.deleted_at", "desc")
    .limit(200)
    .execute();
  for (const row of periods) {
    rows.push({
      kind: "period",
      id: `${row.recurring_expense_id}/${row.due_month}`,
      label: row.name,
      categoryId: null,
      amount: null,
      date: row.due_day,
      deletedAt: row.deleted_at!,
      deletedById: row.deleted_by,
    });
  }

  const labels = await getMemberLabels(
    tx,
    rows.flatMap((row) => (row.deletedById ? [row.deletedById] : [])),
  );
  return rows
    .sort((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime())
    .map(({ deletedById, ...record }) => ({
      ...record,
      deletedBy: deletedById ? (labels.get(deletedById) ?? null) : null,
    }));
}

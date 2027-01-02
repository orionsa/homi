import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import type { Day } from "@/lib/months";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { requireMember } from "../current";

/**
 * The kinds of money records "Deleted" lists. `period` is a skipped payment
 * of a bill; its id is "<billId>/<YYYY-MM>". `income` is recurring income,
 * `incomeEntry` one month's or one-off income. Later tasks add refunds, tags
 * and categories.
 */
export const DELETED_KINDS = [
  "expense",
  "bill",
  "period",
  "income",
  "incomeEntry",
  "refund",
  "tag",
  "category",
] as const;
export type DeletedKind = (typeof DELETED_KINDS)[number];

export type DeletedRecord = {
  kind: DeletedKind;
  id: string;
  /** The record's own words: a description or a name, or null to show its category. */
  label: string | null;
  categoryId: string | null;
  amount: number | null;
  /** A deleted default category that wasn't renamed: its key, to show its translated name. */
  defaultKey?: string | null;
  /** The record's own date: an expense's date, a skipped payment's due month's first day. */
  date: Day | null;
  deletedAt: Date;
  deletedBy: MemberLabel | null;
};

type Row = Omit<DeletedRecord, "deletedBy"> & { deletedById: string | null };

/** Leaves out the rows of imports that were undone. */
const notOfUndoneImport = (importId: "x.source_id" | "e.import_id") => sql<boolean>`not exists (
  select 1 from finance.imports i where i.id = ${sql.ref(importId)} and i.deleted_at is not null)`;

/**
 * The house's deleted money records, newest first, with who deleted them and
 * when (spec 003, AC-1.7, AC-3.10; research R10). Any adult can restore
 * each one. What an undone import brought isn't listed, also what was deleted
 * before the undo: it comes back by importing again (spec 015, AC-5.4).
 */
export async function listDeleted(tx: Transaction): Promise<DeletedRecord[]> {
  const { house } = await requireMember(tx);
  const rows: Row[] = [];

  const expenses = await tx
    .selectFrom("finance.expenses as x")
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
    .where(notOfUndoneImport("x.source_id"))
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

  const incomes = await tx
    .selectFrom("finance.incomes")
    .select(["id", "name", "deleted_at", "deleted_by"])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is not", null)
    .orderBy("deleted_at", "desc")
    .limit(200)
    .execute();
  for (const row of incomes) {
    rows.push({
      kind: "income",
      id: row.id,
      label: row.name,
      categoryId: null,
      amount: null,
      date: null,
      deletedAt: row.deleted_at!,
      deletedById: row.deleted_by,
    });
  }

  const entries = await tx
    .selectFrom("finance.income_entries as e")
    .leftJoin("finance.incomes as i", "i.id", "e.income_id")
    .select([
      "e.id",
      "i.name",
      "e.description",
      "e.amount",
      sql<string>`e.received_on::text`.as("received_on"),
      "e.deleted_at",
      "e.deleted_by",
    ])
    .where("e.house_id", "=", house.id)
    .where("e.deleted_at", "is not", null)
    .where(notOfUndoneImport("e.import_id"))
    .orderBy("e.deleted_at", "desc")
    .limit(200)
    .execute();
  for (const row of entries) {
    rows.push({
      kind: "incomeEntry",
      id: row.id,
      label: row.name ?? row.description,
      categoryId: null,
      amount: toAgorot(row.amount),
      date: row.received_on,
      deletedAt: row.deleted_at!,
      deletedById: row.deleted_by,
    });
  }

  // Refunds of expenses that aren't deleted themselves (those come back with their expense).
  const refunds = await tx
    .selectFrom("finance.refunds as r")
    .innerJoin("finance.expenses as e", "e.id", "r.expense_id")
    .select([
      "r.id",
      "r.description",
      "e.description as expense_description",
      "e.category_id",
      "r.amount",
      sql<string>`r.received_on::text`.as("received_on"),
      "r.deleted_at",
      "r.deleted_by",
    ])
    .where("r.house_id", "=", house.id)
    .where("r.deleted_at", "is not", null)
    .where("e.deleted_at", "is", null)
    .orderBy("r.deleted_at", "desc")
    .limit(200)
    .execute();
  for (const row of refunds) {
    rows.push({
      kind: "refund",
      id: row.id,
      label: row.description ?? row.expense_description,
      categoryId: row.category_id,
      amount: toAgorot(row.amount),
      date: row.received_on,
      deletedAt: row.deleted_at!,
      deletedById: row.deleted_by,
    });
  }

  const tags = await tx
    .selectFrom("finance.tags")
    .select(["id", "name", "deleted_at", "deleted_by"])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is not", null)
    .orderBy("deleted_at", "desc")
    .limit(200)
    .execute();
  for (const row of tags) {
    rows.push({
      kind: "tag",
      id: row.id,
      label: row.name,
      categoryId: null,
      amount: null,
      date: null,
      deletedAt: row.deleted_at!,
      deletedById: row.deleted_by,
    });
  }

  const categories = await tx
    .selectFrom("finance.categories")
    .select(["id", "name", "default_key", "emoji", "deleted_at", "deleted_by"])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is not", null)
    .orderBy("deleted_at", "desc")
    .limit(200)
    .execute();
  for (const row of categories) {
    rows.push({
      kind: "category",
      id: row.id,
      label: row.name,
      defaultKey: row.default_key,
      categoryId: null,
      amount: null,
      date: null,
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

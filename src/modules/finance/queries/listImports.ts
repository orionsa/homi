import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import type { Month } from "@/lib/months";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { requireAdult } from "../current";

export type ImportSummary = {
  id: string;
  spreadsheetName: string;
  month: Month;
  /** How many were imported. */
  expenses: number;
  incomes: number;
  importedAt: Date;
  importedBy: MemberLabel | null;
  /** When it was undone, or null. */
  undoneAt: Date | null;
  /** What undoing would remove now: rows deleted by hand since aren't in it. */
  stillThere: { expenses: number; incomes: number };
  /** How many of those were changed, tagged or refunded since (AC-5.3). */
  changed: number;
};

/** The house's imports, newest first, with the undone ones (spec 015, AC-5.1, AC-5.3). */
export async function listImports(tx: Transaction): Promise<ImportSummary[]> {
  const { house } = await requireAdult(tx);
  // An import's rows are written once in its own transaction, so a later
  // `updated_at` is a change made since. Tags and refunds are rows of their own.
  const { rows } = await sql<{
    id: string;
    spreadsheet_name: string;
    month: string;
    expense_count: number;
    income_count: number;
    created_at: Date;
    created_by: string | null;
    deleted_at: Date | null;
    expenses: number;
    incomes: number;
    changed: number;
  }>`
    select i.id, i.spreadsheet_name, to_char(i.month, 'YYYY-MM') as month,
           i.expense_count, i.income_count, i.created_at, i.created_by, i.deleted_at,
           e.total as expenses, n.total as incomes, e.changed + n.changed as changed
    from finance.imports i
    cross join lateral (
      select count(*)::int as total,
             count(*) filter (
               where x.updated_at > x.created_at
                  or exists (select 1 from finance.expense_tags t
                             where t.expense_id = x.id and t.deleted_at is null)
                  or exists (select 1 from finance.refunds r
                             where r.expense_id = x.id and r.deleted_at is null)
             )::int as changed
      from finance.expenses x
      where x.house_id = i.house_id and x.source = 'import' and x.source_id = i.id
        and x.deleted_at is null
    ) e
    cross join lateral (
      select count(*)::int as total,
             count(*) filter (where y.updated_at > y.created_at)::int as changed
      from finance.income_entries y
      where y.house_id = i.house_id and y.import_id = i.id and y.deleted_at is null
    ) n
    where i.house_id = ${house.id}
    order by i.created_at desc, i.id`.execute(tx);
  const labels = await getMemberLabels(
    tx,
    rows.flatMap((row) => row.created_by ?? []),
  );
  return rows.map((row) => ({
    id: row.id,
    spreadsheetName: row.spreadsheet_name,
    month: row.month,
    expenses: row.expense_count,
    incomes: row.income_count,
    importedAt: new Date(row.created_at),
    importedBy: row.created_by ? (labels.get(row.created_by) ?? null) : null,
    undoneAt: row.deleted_at ? new Date(row.deleted_at) : null,
    stillThere: { expenses: row.expenses, incomes: row.incomes },
    changed: row.changed,
  }));
}

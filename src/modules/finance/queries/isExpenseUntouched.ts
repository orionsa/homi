import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";

/**
 * Whether nobody changed an expense since it was saved, and it has no refund
 * (spec 016, AC-4.2; research R11). `since` is the database's own text of the
 * moment: its times are finer than JavaScript's, so they're compared there.
 */
export async function isExpenseUntouched(
  tx: Transaction,
  id: string,
  since: string,
): Promise<boolean> {
  const { house } = await requireMember(tx);
  const expenseId = idSchema.parse(id);
  const { rows } = await sql<{ untouched: boolean }>`
    select exists (
      select 1 from finance.expenses e
      where e.id = ${expenseId} and e.house_id = ${house.id} and e.deleted_at is null
        and e.updated_at = ${since}::timestamptz
        and not exists (
          select 1 from finance.expense_for_whom w
          where w.expense_id = e.id and w.updated_at > ${since}::timestamptz)
        and not exists (
          select 1 from finance.expense_tags g
          where g.expense_id = e.id and g.updated_at > ${since}::timestamptz)
        and not exists (
          select 1 from finance.refunds r where r.expense_id = e.id and r.deleted_at is null)
    ) as untouched`.execute(tx);
  return rows[0]!.untouched;
}

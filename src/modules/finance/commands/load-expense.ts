import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import type { Day, Month } from "@/lib/months";

import { FinanceError } from "../errors";

export type LockedExpense = {
  id: string;
  houseId: string;
  amount: number;
  categoryId: string;
  isMust: boolean;
  paidOn: Day;
  paidBy: string;
  paymentMethod: string | null;
  description: string | null;
  source: string;
  sourceId: string | null;
  coversFrom: Month | null;
  coversMonths: number | null;
  deleted: boolean;
};

/**
 * Reads one of the house's expenses and locks its row until the transaction
 * ends (research R3), so two changes to it, or to its refunds, can't
 * interleave. Not found, or deleted when `deleted` isn't allowed: `not-found`.
 */
export async function lockExpense(
  tx: Transaction,
  houseId: string,
  id: string,
  options: { deleted?: boolean } = {},
): Promise<LockedExpense> {
  const row = await tx
    .selectFrom("finance.expenses")
    .select([
      "id",
      "house_id",
      "amount",
      "category_id",
      "is_must",
      sql<string>`paid_on::text`.as("paid_on"),
      "paid_by",
      "payment_method",
      "description",
      "source",
      "source_id",
      sql<string | null>`to_char(covers_from, 'YYYY-MM')`.as("covers_from"),
      "covers_months",
      "deleted_at",
    ])
    .where("id", "=", id)
    .where("house_id", "=", houseId)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw new FinanceError("not-found");
  const deleted = row.deleted_at !== null;
  if (deleted !== (options.deleted ?? false)) throw new FinanceError("not-found");
  return {
    id: row.id,
    houseId: row.house_id,
    amount: toAgorot(row.amount),
    categoryId: row.category_id,
    isMust: row.is_must,
    paidOn: row.paid_on,
    paidBy: row.paid_by,
    paymentMethod: row.payment_method,
    description: row.description,
    source: row.source,
    sourceId: row.source_id,
    coversFrom: row.covers_from,
    coversMonths: row.covers_months,
    deleted,
  };
}

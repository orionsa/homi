import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import type { Day } from "@/lib/months";

import { requireMember } from "../current";
import { FinanceError } from "../errors";
import { idSchema } from "../schemas";

export type RefundDetails = {
  id: string;
  expenseId: string;
  amount: number;
  receivedOn: Day;
  description: string | null;
  /** How much this refund may be at most: the expense minus its other refunds (AC-5.2). */
  maxAmount: number;
};

/**
 * One refund of an expense that isn't deleted (spec 003, AC-5.7;
 * contracts/routes.md `/money/refunds/[id]`). Otherwise `not-found`.
 */
export async function getRefund(tx: Transaction, id: string): Promise<RefundDetails> {
  const { house } = await requireMember(tx);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const row = await tx
    .selectFrom("finance.refunds as r")
    .innerJoin("finance.expenses as e", "e.id", "r.expense_id")
    .select([
      "r.id",
      "r.expense_id",
      "r.amount",
      sql<string>`r.received_on::text`.as("received_on"),
      "r.description",
      "e.amount as expense_amount",
      sql<string>`(select coalesce(sum(o.amount), 0) from finance.refunds o
        where o.expense_id = r.expense_id and o.deleted_at is null and o.id <> r.id)`.as("others"),
    ])
    .where("r.id", "=", parsed.data)
    .where("r.house_id", "=", house.id)
    .where("r.deleted_at", "is", null)
    .where("e.deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) throw new FinanceError("not-found");
  return {
    id: row.id,
    expenseId: row.expense_id,
    amount: toAgorot(row.amount),
    receivedOn: row.received_on,
    description: row.description,
    maxAmount: toAgorot(row.expense_amount) - toAgorot(row.others),
  };
}

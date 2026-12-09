import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import type { Day, Month } from "@/lib/months";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { requireMember } from "../current";
import { FinanceError } from "../errors";
import { idSchema, type PaymentMethodInput } from "../schemas";

export type ExpenseDetails = {
  id: string;
  /** What was paid. */
  amount: number;
  /** Its refunds added up. */
  refunded: number;
  /** What it finally cost: paid minus refunded (AC-5.5). */
  finalCost: number;
  categoryId: string;
  isMust: boolean;
  paidOn: Day;
  paidBy: string;
  payer: MemberLabel | null;
  paymentMethod: PaymentMethodInput | null;
  description: string | null;
  /** Where it came from (AC-1.9): "manual" or "recurring" (a bill) in this spec. */
  source: string;
  sourceId: string | null;
  /** The months it counts in, with what it finally cost in each. */
  months: { month: Month; amount: number }[];
  /** Who it was for (FR-005: never in a total). */
  forWhom: string[];
};

/**
 * One expense with everything a person can see or change on it (spec 003,
 * AC-1.6, AC-1.9). Another house's expense, a deleted one or an unknown id
 * is `not-found`; they all look the same (AC-9.1).
 */
export async function getExpense(tx: Transaction, id: string): Promise<ExpenseDetails> {
  const { house } = await requireMember(tx);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const expenseId = parsed.data;

  const row = await tx
    .selectFrom("finance.expenses")
    .select([
      "id",
      "amount",
      "category_id",
      "is_must",
      sql<string>`paid_on::text`.as("paid_on"),
      "paid_by",
      "payment_method",
      "description",
      "source",
      "source_id",
    ])
    .where("id", "=", expenseId)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) throw new FinanceError("not-found");

  const months = await tx
    .selectFrom("finance.expense_months")
    .select([
      sql<string>`to_char(month, 'YYYY-MM')`.as("month"),
      sql<string>`amount - refunded`.as("amount"),
      sql<string>`refunded`.as("refunded"),
    ])
    .where("expense_id", "=", expenseId)
    .where("deleted_at", "is", null)
    .orderBy("month")
    .execute();
  const forWhom = await tx
    .selectFrom("finance.expense_for_whom")
    .select("member_id")
    .where("expense_id", "=", expenseId)
    .where("deleted_at", "is", null)
    .orderBy("created_at")
    .execute();

  const amount = toAgorot(row.amount);
  const refunded = months.reduce((sum, month) => sum + toAgorot(month.refunded), 0);
  const labels = await getMemberLabels(tx, [row.paid_by]);
  return {
    id: row.id,
    amount,
    refunded,
    finalCost: amount - refunded,
    categoryId: row.category_id,
    isMust: row.is_must,
    paidOn: row.paid_on,
    paidBy: row.paid_by,
    payer: labels.get(row.paid_by) ?? null,
    paymentMethod: row.payment_method as PaymentMethodInput | null,
    description: row.description,
    source: row.source,
    sourceId: row.source_id,
    months: months.map((month) => ({ month: month.month, amount: toAgorot(month.amount) })),
    forWhom: forWhom.map((each) => each.member_id),
  };
}

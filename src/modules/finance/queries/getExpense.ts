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
  /** Where it came from (AC-1.9): "manual", "recurring" (a bill) or "shopping" (a trip, spec 005), "task" (spec 007) or "import" (an old spreadsheet, spec 015). */
  source: string;
  sourceId: string | null;
  /** For an expense from a recurring bill: the bill and the payment it confirmed (AC-1.9). */
  bill: { id: string; name: string; dueMonth: Month; deleted: boolean } | null;
  /** The months it counts in, with what it finally cost in each. */
  months: { month: Month; amount: number }[];
  /** Who it was for (FR-005: never in a total). */
  forWhom: string[];
  /** Where it was bought (AC-1.4, AC-7.6), or null. */
  store: { id: string; name: string } | null;
  /** Its tags, by name (AC-6.2). */
  tags: { id: string; name: string }[];
  /** Its refunds that aren't deleted, oldest first (AC-5.5). */
  refunds: { id: string; amount: number; receivedOn: Day; description: string | null }[];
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
      "store_id",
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

  const bill =
    row.source === "recurring" && row.source_id !== null
      ? await tx
          .selectFrom("finance.recurring_periods as p")
          .innerJoin("finance.recurring_expenses as b", "b.id", "p.recurring_expense_id")
          .select([
            "b.id",
            "b.name",
            sql<string>`to_char(p.due_month, 'YYYY-MM')`.as("due_month"),
            "b.deleted_at",
          ])
          .where("p.id", "=", row.source_id)
          .where("p.house_id", "=", house.id)
          .executeTakeFirst()
      : undefined;

  const store =
    row.store_id === null
      ? undefined
      : await tx
          .selectFrom("finance.stores")
          .select(["id", "name"])
          .where("id", "=", row.store_id)
          .executeTakeFirst();
  const tags = await tx
    .selectFrom("finance.expense_tags as x")
    .innerJoin("finance.tags as t", "t.id", "x.tag_id")
    .select(["t.id", "t.name"])
    .where("x.expense_id", "=", expenseId)
    .where("x.deleted_at", "is", null)
    .where("t.deleted_at", "is", null)
    .orderBy(sql`lower(t.name)`)
    .execute();
  const refunds = await tx
    .selectFrom("finance.refunds")
    .select(["id", "amount", sql<string>`received_on::text`.as("received_on"), "description"])
    .where("expense_id", "=", expenseId)
    .where("deleted_at", "is", null)
    .orderBy("received_on")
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
    bill: bill
      ? {
          id: bill.id,
          name: bill.name,
          dueMonth: bill.due_month,
          deleted: bill.deleted_at !== null,
        }
      : null,
    months: months.map((month) => ({ month: month.month, amount: toAgorot(month.amount) })),
    forWhom: forWhom.map((each) => each.member_id),
    store: store ?? null,
    tags,
    refunds: refunds.map((refund) => ({
      id: refund.id,
      amount: toAgorot(refund.amount),
      receivedOn: refund.received_on,
      description: refund.description,
    })),
  };
}

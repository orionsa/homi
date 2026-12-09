import type { Transaction } from "@/lib/db/transaction";
import { firstDayOf, monthOf } from "@/lib/months";

import { requireMember } from "../current";
import { refusalsAsFinanceErrors } from "../errors";
import { assertActiveAdult } from "../members";
import { createBillSchema } from "../schemas";
import { assertCategoryInHouse } from "./category-check";

/**
 * Sets up a recurring bill (spec 003, AC-3.1): the bill and its first
 * version (amount, category, must, payer, payment method), effective from
 * its first payment's month. Its payments are worked out from it whenever
 * they're needed (research R5); nothing else is stored until a payment is
 * confirmed, changed or skipped.
 *
 * @returns the new bill's id
 */
export async function createBill(tx: Transaction, input: unknown): Promise<string> {
  const { member, house } = await requireMember(tx);
  const bill = createBillSchema.parse(input);
  await assertCategoryInHouse(tx, house.id, bill.categoryId);
  const payerId = bill.payerId ?? member.id;
  if (bill.payerId !== undefined) await assertActiveAdult(tx, payerId);

  return refusalsAsFinanceErrors(async () => {
    const { id } = await tx
      .insertInto("finance.recurring_expenses")
      .values({
        house_id: house.id,
        name: bill.name,
        frequency: bill.frequency,
        counting: bill.counting,
        spread_side: bill.spreadSide,
        is_fixed: bill.isFixed,
        first_due_on: bill.firstDueOn,
        ends_on: bill.endsOn,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await tx
      .insertInto("finance.recurring_expense_versions")
      .values({
        house_id: house.id,
        recurring_expense_id: id,
        effective_from: firstDayOf(monthOf(bill.firstDueOn)),
        amount: bill.amount,
        category_id: bill.categoryId,
        is_must: bill.isMust ?? true,
        payer_id: payerId,
        payment_method: bill.paymentMethod ?? null,
      })
      .execute();
    return id;
  });
}

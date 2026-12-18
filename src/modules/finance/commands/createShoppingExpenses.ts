import type { Transaction } from "@/lib/db/transaction";

import { checkBudgetAlerts } from "../budget-alerts";
import { requireMember } from "../current";
import { refusalsAsFinanceErrors } from "../errors";
import { writeExpenseMonths } from "../expense-months";
import { assertActiveAdult } from "../members";
import { FinanceError } from "../errors";
import { createShoppingExpensesSchema } from "../schemas";
import { assertCategoryInHouse } from "./category-check";
import { assertStoreInHouse } from "./stores";

export type ShoppingExpenses = {
  /** The must expense, or null when the must amount was 0. */
  mustExpenseId: string | null;
  /** The nice-to-have expense, or null when the not-must amount was 0. */
  notMustExpenseId: string | null;
};

/**
 * The expenses of a finished shopping trip (spec 005, AC-2.5; research R4):
 * one must expense for the receipt's must amount and one nice-to-have
 * expense for its not-must amount, each skipped when its amount is 0. Both
 * get the list's category, the store, the payer and the date given, their
 * own description (empty means none), and say they came from the trip (source "shopping", source id the trip). They are
 * ordinary expenses from then on: edited and deleted in money like any other.
 *
 * Called by `shopping.finishTrip` inside its transaction, so the trip and
 * its expenses are saved together or not at all; finishTrip's lock on the
 * trip keeps two finishes apart. As a second guard, a trip that already has
 * expenses here (deleted ones included) is refused with "already-recorded",
 * so a month is never counted twice. The category, store and payer are
 * checked like any expense's: the payer must be an active adult. A hidden
 * store is accepted (past trips keep theirs); not offering hidden stores
 * for new trips is the store picker's job (T013).
 */
export async function createShoppingExpenses(
  tx: Transaction,
  input: unknown,
): Promise<ShoppingExpenses> {
  const { house } = await requireMember(tx);
  const trip = createShoppingExpensesSchema.parse(input);
  await assertCategoryInHouse(tx, house.id, trip.categoryId);
  await assertStoreInHouse(tx, house.id, trip.storeId);
  await assertActiveAdult(tx, trip.paidBy);
  const recorded = await tx
    .selectFrom("finance.expenses")
    .select("id")
    .where("house_id", "=", house.id)
    .where("source", "=", "shopping")
    .where("source_id", "=", trip.tripId)
    .executeTakeFirst();
  if (recorded) throw new FinanceError("already-recorded");

  const create = async (
    amount: number,
    isMust: boolean,
    description: string | null | undefined,
  ): Promise<string | null> => {
    if (amount === 0) return null;
    return refusalsAsFinanceErrors(async () => {
      const { id } = await tx
        .insertInto("finance.expenses")
        .values({
          house_id: house.id,
          amount,
          category_id: trip.categoryId,
          is_must: isMust,
          description: description ?? null,
          paid_on: trip.paidOn,
          paid_by: trip.paidBy,
          store_id: trip.storeId,
          source: "shopping",
          source_id: trip.tripId,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      await writeExpenseMonths(tx, {
        id,
        houseId: house.id,
        amount,
        paidOn: trip.paidOn,
        coversFrom: null,
        coversMonths: null,
      });
      return id;
    });
  };

  const created = {
    mustExpenseId: await create(trip.mustAmount, true, trip.mustDescription),
    notMustExpenseId: await create(trip.notMustAmount, false, trip.notMustDescription),
  };
  // Spec 009 (research R3): this month's budget alerts, in the same transaction.
  await checkBudgetAlerts(tx, [trip.categoryId]);
  return created;
}

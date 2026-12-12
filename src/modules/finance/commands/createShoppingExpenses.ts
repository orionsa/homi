import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsFinanceErrors } from "../errors";
import { writeExpenseMonths } from "../expense-months";
import { assertActiveAdult } from "../members";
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
 * get the list's category, the store, the payer and the date given, and say
 * they came from the trip (source "shopping", source id the trip). They are
 * ordinary expenses from then on: edited and deleted in money like any other.
 *
 * Called by `shopping.finishTrip` inside its transaction, so the trip and
 * its expenses are saved together or not at all. The category, store and
 * payer are checked like any expense's.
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

  const create = async (amount: number, isMust: boolean): Promise<string | null> => {
    if (amount === 0) return null;
    return refusalsAsFinanceErrors(async () => {
      const { id } = await tx
        .insertInto("finance.expenses")
        .values({
          house_id: house.id,
          amount,
          category_id: trip.categoryId,
          is_must: isMust,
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

  return {
    mustExpenseId: await create(trip.mustAmount, true),
    notMustExpenseId: await create(trip.notMustAmount, false),
  };
}

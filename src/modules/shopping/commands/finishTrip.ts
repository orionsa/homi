import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { createShoppingExpenses, createStore, isFinanceError } from "@/modules/finance";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors, ShoppingError } from "../errors";
import { TRIP_ITEM_COLUMNS, toTripItem } from "../items";
import { finishTripSchema } from "../schemas";
import { startNextTrip } from "./next-trip";

export type FinishedTrip = {
  /** The must and nice-to-have expenses; null for an amount of 0 (AC-2.5, AC-2.6). */
  mustExpenseId: string | null;
  notMustExpenseId: string | null;
  /** The list's new current trip; null for a quick list, which has none (T016). */
  nextTripId: string | null;
};

/**
 * Finishes a trip (spec 005, AC-2.5–2.7, AC-2.9; research R4), all in the
 * caller's one transaction, so any failure leaves nothing changed:
 *
 * 1. Locks the trip. A finished one is `already-finished`: two adults
 *    finishing at the same moment create one set of expenses (AC-2.9). A trip
 *    with nothing checked is `nothing-checked`.
 * 2. A new store name is added to the house's stores first (finance's
 *    `createStore`, which finds one of that name instead of adding twice).
 * 3. Finance creates the expenses: one must and one nice-to-have, none for an
 *    amount of 0, in the list's category, paid by the caller today in the
 *    house's time zone (so 00:30 in Israel is the new day).
 * 4. The trip is marked finished with its store, category, amounts and
 *    expenses; nobody is "going" on it any more.
 * 5. A recurring list starts its next trip: the regular items plus the
 *    unchecked items chosen to carry over, each name once (AC-2.7). Ids that
 *    aren't unchecked items of this trip (checked, or removed meanwhile) are
 *    skipped.
 */
export async function finishTrip(tx: Transaction, input: unknown): Promise<FinishedTrip> {
  const { house, member } = await requireMember(tx);
  const finish = finishTripSchema.parse(input);

  const trip = await tx
    .selectFrom("shopping.trips")
    .select(["id", "list_id", "finished_at"])
    .where("id", "=", finish.tripId)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!trip) throw new ShoppingError("not-found");
  if (trip.finished_at !== null) throw new ShoppingError("already-finished");

  const list = await tx
    .selectFrom("shopping.lists")
    .select(["id", "kind", "category_id"])
    .where("id", "=", trip.list_id)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!list) throw new ShoppingError("not-found");

  const items = (
    await tx
      .selectFrom("shopping.trip_items")
      .select(TRIP_ITEM_COLUMNS)
      .where("trip_id", "=", trip.id)
      .where("deleted_at", "is", null)
      .orderBy("created_at")
      .orderBy("id")
      .execute()
  ).map(toTripItem);
  if (!items.some((item) => item.checkedAt !== null)) throw new ShoppingError("nothing-checked");

  // The list's own category; a list without one (a quick list) uses the one chosen.
  const categoryId = list.category_id ?? finish.categoryId;
  if (!categoryId) throw new ShoppingError("invalid");

  const expenses = await asShoppingErrors(async () => {
    const storeId = finish.storeId ?? (await createStore(tx, finish.newStoreName));
    const created = await createShoppingExpenses(tx, {
      tripId: trip.id,
      mustAmount: finish.mustAmount,
      notMustAmount: finish.notMustAmount,
      categoryId,
      storeId,
      paidBy: member.id,
      paidOn: todayIn(house.timeZone),
    });
    return { storeId, ...created };
  });

  await refusalsAsShoppingErrors(() =>
    tx
      .updateTable("shopping.trips")
      .set({
        finished_at: sql<Date>`now()`,
        finished_by: member.id,
        store_id: expenses.storeId,
        category_id: categoryId,
        must_amount: finish.mustAmount,
        not_must_amount: finish.notMustAmount,
        must_expense_id: expenses.mustExpenseId,
        not_must_expense_id: expenses.notMustExpenseId,
        going_by: null,
        going_since: null,
      })
      .where("id", "=", trip.id)
      .execute(),
  );

  let nextTripId: string | null = null;
  if (list.kind === "recurring") {
    const carry = new Set(finish.carryOverItemIds);
    nextTripId = await startNextTrip(tx, {
      houseId: house.id,
      listId: list.id,
      carriedOver: items.filter((item) => item.checkedAt === null && carry.has(item.id)),
    });
  }

  return {
    mustExpenseId: expenses.mustExpenseId,
    notMustExpenseId: expenses.notMustExpenseId,
    nextTripId,
  };
}

/**
 * Finance's refusals as shopping's: a trip whose expenses already exist is
 * `already-finished`, a category or store that isn't the house's `not-found`,
 * a caller who may not pay (not an active adult) `not-allowed`, and anything
 * else finance refuses `invalid`. Other errors are thrown as they are.
 */
async function asShoppingErrors<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    if (isFinanceError(error)) {
      if (error.code === "already-recorded") throw new ShoppingError("already-finished");
      if (error.code === "not-found") throw new ShoppingError("not-found");
      if (error.code === "not-allowed" || error.code === "invalid-member") {
        throw new ShoppingError("not-allowed");
      }
      throw new ShoppingError("invalid");
    }
    throw error;
  }
}

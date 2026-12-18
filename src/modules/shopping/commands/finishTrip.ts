import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { createShoppingExpenses, createStore, isFinanceError } from "@/modules/finance";
import { withdraw } from "@/modules/notifications";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors, ShoppingError } from "../errors";
import { TRIP_ITEM_COLUMNS, toTripItem, type TripItem } from "../items";
import { nameKey } from "../names";
import { finishTripSchema } from "../schemas";
import { assertVisibleCategory } from "./lists";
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
 * 1. Locks the list, then the trip (the order deleting a list uses, so the
 *    two never wait on each other). A finished one is `already-finished`: two adults
 *    finishing at the same moment create one set of expenses (AC-2.9). Only
 *    the adult going shopping on the trip may finish it (AC-2.4): anyone
 *    else, or anyone while nobody is going, is `not-going`. A trip with
 *    nothing checked is `nothing-checked`.
 * 2. A new store name is added to the house's stores first (finance's
 *    `createStore`, which finds one of that name instead of adding twice).
 * 3. Finance creates the expenses: one must and one nice-to-have, none for an
 *    amount of 0, in the list's category, paid by the caller today in the
 *    house's time zone (so 00:30 in Israel is the new day), each with its
 *    description from the form (AC-2.5). Both amounts 0 is refused (AC-2.6).
 * 4. The trip is marked finished with its store, category, amounts and
 *    expenses; nobody is "going" on it any more.
 * 5. A recurring list starts its next trip: the regular items plus the
 *    unchecked items chosen to carry over, each name once (AC-2.7). Ids that
 *    aren't unchecked items of this trip (checked, or removed meanwhile) are
 *    skipped. A quick list is archived instead, and the unchecked items
 *    chosen go to the recurring list given, if any (AC-4.3).
 */
export async function finishTrip(tx: Transaction, input: unknown): Promise<FinishedTrip> {
  const { house, member } = await requireMember(tx);
  const finish = finishTripSchema.parse(input);

  // The trip's list (a trip never changes list), locked before the trip.
  const listOf = await tx
    .selectFrom("shopping.trips")
    .select("list_id")
    .where("id", "=", finish.tripId)
    .where("house_id", "=", house.id)
    .executeTakeFirst();
  if (!listOf) throw new ShoppingError("not-found");
  const list = await tx
    .selectFrom("shopping.lists")
    .select(["id", "kind", "category_id"])
    .where("id", "=", listOf.list_id)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!list) throw new ShoppingError("not-found");

  const trip = await tx
    .selectFrom("shopping.trips")
    .select(["id", "list_id", "finished_at", "going_by"])
    .where("id", "=", finish.tripId)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!trip) throw new ShoppingError("not-found");
  if (trip.finished_at !== null) throw new ShoppingError("already-finished");
  if (trip.going_by !== member.id) throw new ShoppingError("not-going");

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
  // A chosen category must be one offered: visible, of the house.
  if (!list.category_id) await assertVisibleCategory(tx, categoryId);

  const expenses = await asShoppingErrors(async () => {
    const storeId = finish.storeId ?? (await createStore(tx, finish.newStoreName));
    const created = await createShoppingExpenses(tx, {
      tripId: trip.id,
      mustAmount: finish.mustAmount,
      notMustAmount: finish.notMustAmount,
      mustDescription: finish.mustDescription,
      notMustDescription: finish.notMustDescription,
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
  // Spec 008 (R5, AC-5.6): "going shopping" no longer applies.
  await withdraw(tx, { subject: { type: "trip", id: trip.id }, types: ["going_shopping"] });

  let nextTripId: string | null = null;
  if (list.kind === "quick") {
    // A quick list has one trip: finished, it leaves Shopping (R7, AC-4.3).
    await tx
      .updateTable("shopping.lists")
      .set({ archived_at: sql<Date>`now()` })
      .where("id", "=", list.id)
      .execute();
    if (finish.moveToListId) {
      const chosen = new Set(finish.carryOverItemIds);
      await moveToRecurringList(tx, {
        houseId: house.id,
        listId: finish.moveToListId,
        items: items.filter((item) => item.checkedAt === null && chosen.has(item.id)),
      });
    }
  } else if (finish.moveToListId) {
    throw new ShoppingError("invalid");
  } else {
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
 * A quick list's unchecked items added to a recurring list's current list
 * (AC-4.3): as they were (group, quantity, note, not-must), except names
 * already there, which are skipped, also when someone adds the same name at
 * the same moment. The audit columns name whoever finished, as for
 * carried-over items. If that list is being finished at the same moment, its
 * next list gets them.
 */
async function moveToRecurringList(
  tx: Transaction,
  { houseId, listId, items }: { houseId: string; listId: string; items: TripItem[] },
): Promise<void> {
  const currentTrip = () =>
    tx
      .selectFrom("shopping.trips as t")
      .innerJoin("shopping.lists as l", "l.id", "t.list_id")
      .select("t.id")
      .where("l.id", "=", listId)
      .where("l.house_id", "=", houseId)
      .where("l.kind", "=", "recurring")
      .where("l.deleted_at", "is", null)
      .where("t.finished_at", "is", null)
      .where("t.deleted_at", "is", null)
      // Waits for a finish of that list in progress; the list row stays free.
      .forUpdate("t")
      .executeTakeFirst();
  // Read again once: a finish that was in progress has started the next trip.
  const target = (await currentTrip()) ?? (await currentTrip());
  if (!target) throw new ShoppingError("not-found");
  if (items.length === 0) return;
  const there = await tx
    .selectFrom("shopping.trip_items")
    .select("name")
    .where("trip_id", "=", target.id)
    .where("deleted_at", "is", null)
    .execute();
  const names = new Set(there.map((row) => nameKey(row.name)));
  const rows = items
    .filter((item) => {
      const key = nameKey(item.name);
      if (names.has(key)) return false;
      names.add(key);
      return true;
    })
    .map((item) => ({
      house_id: houseId,
      trip_id: target.id,
      name: item.name,
      group_key: item.group,
      quantity: item.quantity,
      note: item.note,
      is_not_must: item.isNotMust,
    }));
  if (rows.length > 0) {
    await refusalsAsShoppingErrors(() =>
      tx
        .insertInto("shopping.trip_items")
        .values(rows)
        // Someone adding the same name meanwhile: theirs stays, as in addItem.
        .onConflict((conflict) =>
          conflict.columns(["trip_id", "name_key"]).where("deleted_at", "is", null).doNothing(),
        )
        .execute(),
    );
  }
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

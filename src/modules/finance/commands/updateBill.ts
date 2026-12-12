import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { firstDayOf, todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { FinanceError, refusalsAsFinanceErrors } from "../errors";
import { assertActiveAdult } from "../members";
import { loadBills, periodsOf } from "../queries/loadBills";
import { idSchema, monthSchema, scopeSchema, updateBillSchema } from "../schemas";
import { setBillVersionFrom } from "./bill-versions";
import { assertCategoryInHouse } from "./category-check";

/**
 * Changes a recurring bill (spec 003, AC-3.8, AC-3.9; research R7).
 *
 * - **Name and end date** change the bill itself. Setting an end date stops
 *   it: no payment due after it is counted or waits (AC-3.9); expenses
 *   already added stay.
 * - **Amount, category, must, payer and payment method** change either
 *   "just this one" payment (`scope: "this"`: only that due month's row) or
 *   "from now on" (`scope: "from-now-on"`: a version from that due month).
 *   Earlier payments never change.
 *
 * A paid payment isn't changed here: its expense is (with its own scope).
 */
export async function updateBill(
  tx: Transaction,
  id: string,
  input: unknown,
  options: { scope?: string; dueMonth?: string } = {},
): Promise<void> {
  const { house } = await requireMember(tx);
  const billId = idSchema.safeParse(id);
  if (!billId.success) throw new FinanceError("not-found");
  const scope = scopeSchema.parse(options.scope ?? "this");
  const change = updateBillSchema.parse(input);
  const versionChange = {
    ...(change.amount !== undefined ? { amount: change.amount } : {}),
    ...(change.categoryId !== undefined ? { categoryId: change.categoryId } : {}),
    ...(change.isMust !== undefined ? { isMust: change.isMust } : {}),
    ...(change.payerId !== undefined ? { payerId: change.payerId } : {}),
    ...(change.paymentMethod !== undefined ? { paymentMethod: change.paymentMethod } : {}),
  };
  const changesPayments = Object.keys(versionChange).length > 0;
  // A payment's month is needed only for changes to its amount, category, must, payer or method.
  const dueMonth = monthSchema.safeParse(options.dueMonth);
  if (changesPayments && !dueMonth.success) throw new FinanceError("not-found");

  const [loaded] = await loadBills(tx, house.id, { billId: billId.data, forUpdate: true });
  if (!loaded) throw new FinanceError("not-found");
  if (change.endsOn && change.endsOn < loaded.bill.firstDueOn) throw new FinanceError("invalid");
  if (change.categoryId !== undefined) await assertCategoryInHouse(tx, house.id, change.categoryId);
  if (change.payerId !== undefined) await assertActiveAdult(tx, change.payerId);

  const today = todayIn(house.timeZone);
  const period = dueMonth.success
    ? periodsOf(loaded, dueMonth.data, today).find((each) => each.dueMonth === dueMonth.data)
    : undefined;
  if (changesPayments && (!period || period.status === "skipped")) {
    throw new FinanceError("not-found");
  }

  await refusalsAsFinanceErrors(async () => {
    if (change.name !== undefined || change.endsOn !== undefined) {
      await tx
        .updateTable("finance.recurring_expenses")
        .set({
          ...(change.name !== undefined ? { name: change.name } : {}),
          ...(change.endsOn !== undefined ? { ends_on: change.endsOn } : {}),
        })
        .where("id", "=", loaded.id)
        .execute();
    }
    if (!changesPayments || !period || !dueMonth.success) return;

    if (scope === "from-now-on") {
      await setBillVersionFrom(tx, house.id, loaded, dueMonth.data, versionChange);
      return;
    }
    if (period.status === "confirmed") throw new FinanceError("invalid");
    const values = {
      ...(change.amount !== undefined ? { amount: change.amount } : {}),
      ...(change.categoryId !== undefined ? { category_id: change.categoryId } : {}),
      ...(change.isMust !== undefined ? { is_must: change.isMust } : {}),
      ...(change.payerId !== undefined ? { payer_id: change.payerId } : {}),
      ...(change.paymentMethod !== undefined
        ? { payment_method: change.paymentMethod ?? "none" }
        : {}),
    };
    const stored = loaded.stored.find((row) => row.dueMonth === dueMonth.data);
    if (stored) {
      await tx
        .updateTable("finance.recurring_periods")
        .set(values)
        .where("id", "=", stored.id)
        .execute();
    } else {
      await tx
        .insertInto("finance.recurring_periods")
        .values({
          house_id: house.id,
          recurring_expense_id: loaded.id,
          due_month: firstDayOf(dueMonth.data),
          status: "expected",
          ...values,
        })
        .execute();
    }
  });
}

/**
 * Skips one payment of a bill (edge case "a fixed bill not paid this
 * month"): it stops counting and waiting. Its row is soft-deleted, so
 * "Deleted" can bring it back (`restoreBillPeriod`).
 */
export async function skipBillPeriod(tx: Transaction, id: string, dueMonth: string): Promise<void> {
  const { house } = await requireMember(tx);
  const billId = idSchema.safeParse(id);
  const month = monthSchema.safeParse(dueMonth);
  if (!billId.success || !month.success) throw new FinanceError("not-found");
  const [loaded] = await loadBills(tx, house.id, { billId: billId.data, forUpdate: true });
  if (!loaded) throw new FinanceError("not-found");
  const period = periodsOf(loaded, month.data, todayIn(house.timeZone)).find(
    (each) => each.dueMonth === month.data,
  );
  if (!period || period.status !== "open") throw new FinanceError("not-found");
  const stored = loaded.stored.find((row) => row.dueMonth === month.data);
  const rowId =
    stored?.id ??
    (
      await tx
        .insertInto("finance.recurring_periods")
        .values({
          house_id: house.id,
          recurring_expense_id: loaded.id,
          due_month: firstDayOf(month.data),
          status: "expected",
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  await tx
    .updateTable("finance.recurring_periods")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", rowId)
    .execute();
}

/** Brings a skipped payment back: it counts and waits again. */
export async function restoreBillPeriod(
  tx: Transaction,
  id: string,
  dueMonth: string,
): Promise<void> {
  const { house } = await requireMember(tx);
  const billId = idSchema.safeParse(id);
  const month = monthSchema.safeParse(dueMonth);
  if (!billId.success || !month.success) throw new FinanceError("not-found");
  const [loaded] = await loadBills(tx, house.id, { billId: billId.data, forUpdate: true });
  const stored = loaded?.stored.find((row) => row.dueMonth === month.data && row.skipped);
  if (!loaded || !stored) throw new FinanceError("not-found");
  await tx
    .updateTable("finance.recurring_periods")
    .set({ deleted_at: null })
    .where("id", "=", stored.id)
    .execute();
}

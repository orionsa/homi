import { randomUUID } from "node:crypto";

import type { Transaction } from "@/lib/db/transaction";
import { addMonths, firstDayOf, todayIn, type Month } from "@/lib/months";
import { withdraw } from "@/modules/notifications";

import { checkBudgetAlerts } from "../budget-alerts";
import { FREQUENCY_MONTHS } from "../arithmetic/billPeriods";
import { requireMember } from "../current";
import { FinanceError, refusalsAsFinanceErrors } from "../errors";
import { writeExpenseMonths } from "../expense-months";
import { loadBills, periodsOf, type LoadedBill } from "../queries/loadBills";
import { confirmPeriodSchema, idSchema, monthSchema } from "../schemas";
import { setBillVersionFrom } from "./bill-versions";

export type ConfirmResult = { expenseId: string; alreadyPaid: boolean };

/**
 * "Paid" on a fixed bill, or "Enter amount" on a variable one (spec 003,
 * AC-3.3, AC-3.7; research R6): turns one payment of a bill into a real
 * expense, exactly once.
 *
 * In one transaction:
 * 1. the bill's row is locked, so a second confirmation from another phone
 *    waits for this one;
 * 2. a payment that is already confirmed returns its expense with
 *    `alreadyPaid` and creates nothing (SC-004);
 * 3. otherwise the expense is created (source "recurring bill", its source
 *    the payment's row), with its months, and the payment is marked
 *    confirmed. The unique row per bill and due month is a second guard.
 *
 * The expense takes the payment's amount, category, must, payer and payment
 * method; its date is the payment's due date for a fixed bill and today for
 * a variable one, both changeable. A spread bill's expense counts in the
 * months the payment covers; for a variable bill those can be changed (a
 * late or combined bill). Entering a variable bill's real amount also sets
 * the bill's amount from its next payment on, so later estimates follow it
 * (research R7): the real amount, or its share per payment when it covered a
 * different number of months.
 */
export async function confirmBillPeriod(
  tx: Transaction,
  billId: string,
  dueMonth: string,
  input: unknown = {},
): Promise<ConfirmResult> {
  const { house } = await requireMember(tx);
  const id = idSchema.safeParse(billId);
  const month = monthSchema.safeParse(dueMonth);
  if (!id.success || !month.success) throw new FinanceError("not-found");
  const change = confirmPeriodSchema.parse(input);

  const [loaded] = await loadBills(tx, house.id, { billId: id.data, forUpdate: true });
  if (!loaded) throw new FinanceError("not-found");
  const today = todayIn(house.timeZone);
  const period = periodsOf(loaded, month.data, today).find((each) => each.dueMonth === month.data);
  if (!period || period.status === "skipped") throw new FinanceError("not-found");
  const stored = loaded.stored.find((row) => row.dueMonth === month.data);
  if (period.status === "confirmed" && stored?.expenseId) {
    return { expenseId: stored.expenseId, alreadyPaid: true };
  }

  const step = FREQUENCY_MONTHS[loaded.bill.frequency];
  const amount = change.amount ?? period.amount;
  const paidOn = change.paidOn ?? (loaded.bill.isFixed ? period.dueOn : today);
  // Which months: the payment's own, or (variable bills) the ones entered.
  const months: Month[] =
    !loaded.bill.isFixed && change.coversFrom !== undefined
      ? Array.from({ length: change.coversMonths ?? period.months.length }, (_, index) =>
          addMonths(change.coversFrom!, index),
        )
      : period.months;
  // A fixed bill counted in the month paid counts in its expense's own month
  // (its date, so a payment made early counts when it was made). A spread
  // bill, and every variable bill, counts in the months the payment covers.
  const spread = loaded.bill.counting === "spread" || !loaded.bill.isFixed;
  const coversFrom = spread ? (months[0] ?? null) : null;
  const coversMonths = spread ? months.length : null;

  return refusalsAsFinanceErrors(async () => {
    const periodId = stored?.id ?? randomUUID();
    const { id: expenseId } = await tx
      .insertInto("finance.expenses")
      .values({
        house_id: house.id,
        amount,
        category_id: period.categoryId,
        is_must: period.isMust,
        paid_on: paidOn,
        paid_by: period.payerId,
        payment_method: period.paymentMethod,
        description: loaded.name,
        source: "recurring",
        source_id: periodId,
        covers_from: coversFrom === null ? null : firstDayOf(coversFrom),
        covers_months: coversMonths,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await writeExpenseMonths(tx, {
      id: expenseId,
      houseId: house.id,
      amount,
      paidOn,
      coversFrom,
      coversMonths,
    });
    if (stored) {
      // Only a payment that is still unpaid (a second guard under the bill's lock).
      const result = await tx
        .updateTable("finance.recurring_periods")
        .set({ status: "confirmed", expense_id: expenseId })
        .where("id", "=", stored.id)
        .where("status", "=", "expected")
        .executeTakeFirst();
      if (result.numUpdatedRows === 0n) throw new FinanceError("paid-again");
    } else {
      await tx
        .insertInto("finance.recurring_periods")
        .values({
          id: periodId,
          house_id: house.id,
          recurring_expense_id: loaded.id,
          due_month: firstDayOf(month.data),
          status: "confirmed",
          expense_id: expenseId,
        })
        .execute();
    }
    if (!loaded.bill.isFixed && change.amount !== undefined) {
      const perPayment = Math.floor((amount * step) / months.length);
      await followRealBill(tx, house.id, loaded, addMonths(month.data, step), perPayment);
    }
    // Spec 008 (R5, AC-5.6): "bill waiting" no longer applies.
    await withdraw(tx, {
      subject: { type: "bill_period", id: `${loaded.id}:${month.data}` },
      types: ["bill_waiting"],
    });
    // Spec 009 (research R3): a paid bill is real spending now.
    await checkBudgetAlerts(tx, [period.categoryId]);
    return { expenseId, alreadyPaid: false };
  });
}

/** A variable bill's next payments follow its real bill (research R7). */
async function followRealBill(
  tx: Transaction,
  houseId: string,
  loaded: LoadedBill,
  fromMonth: Month,
  amount: number,
): Promise<void> {
  if (amount < 1) return;
  await setBillVersionFrom(tx, houseId, loaded, fromMonth, { amount });
}

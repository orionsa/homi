import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { addMonths, type Day, type Month } from "@/lib/months";

import {
  billPeriods,
  type Bill,
  type BillPeriod,
  type BillVersion,
  type PaymentMethod,
  type StoredPeriod,
} from "../arithmetic/billPeriods";

/**
 * A house's recurring bills, read from the database into the shapes the
 * bill-periods rule works on (spec 003, research R5). The month summary, the
 * month's list, the waiting card, the bills list and a bill's page all read
 * bills through here, so they all see the same periods.
 */

export type LoadedBill = {
  id: string;
  name: string;
  bill: Bill;
  versions: BillVersion[];
  stored: (StoredPeriod & { id: string })[];
  deletedAt: Date | null;
  deletedBy: string | null;
};

type Options = {
  billId?: string;
  /** Only these bills (spec 010: a document's bill). */
  billIds?: readonly string[];
  includeDeleted?: boolean;
  forUpdate?: boolean;
};

/** The house's bills (not deleted, unless asked), each with its versions and stored periods. */
export async function loadBills(
  tx: Transaction,
  houseId: string,
  options: Options = {},
): Promise<LoadedBill[]> {
  let query = tx
    .selectFrom("finance.recurring_expenses")
    .select([
      "id",
      "name",
      "frequency",
      "counting",
      "spread_side",
      "is_fixed",
      sql<string>`first_due_on::text`.as("first_due_on"),
      sql<string | null>`ends_on::text`.as("ends_on"),
      sql<string | null>`to_char(resumes_on, 'YYYY-MM')`.as("resumes_on"),
      "deleted_at",
      "deleted_by",
    ])
    .where("house_id", "=", houseId)
    .orderBy("created_at")
    .orderBy("id");
  if (options.billId !== undefined) query = query.where("id", "=", options.billId);
  if (options.billIds !== undefined) {
    if (options.billIds.length === 0) return [];
    query = query.where("id", "in", [...options.billIds]);
  }
  if (!options.includeDeleted) query = query.where("deleted_at", "is", null);
  if (options.forUpdate) query = query.forUpdate();
  const bills = await query.execute();
  if (bills.length === 0) return [];
  const ids = bills.map((bill) => bill.id);

  const versions = await tx
    .selectFrom("finance.recurring_expense_versions")
    .select([
      "recurring_expense_id",
      sql<string>`to_char(effective_from, 'YYYY-MM')`.as("effective_from"),
      "amount",
      "category_id",
      "is_must",
      "payer_id",
      "payment_method",
    ])
    .where("recurring_expense_id", "in", ids)
    .where("deleted_at", "is", null)
    .orderBy("effective_from")
    .execute();

  // Every stored period, skipped ones (soft-deleted) included; a paid one
  // with the months its expense counts in (its expense not deleted).
  const periods = await tx
    .selectFrom("finance.recurring_periods as p")
    .leftJoin("finance.expenses as e", (join) =>
      join.onRef("e.id", "=", "p.expense_id").on("e.deleted_at", "is", null),
    )
    .select([
      "p.id",
      "p.recurring_expense_id",
      sql<string>`to_char(p.due_month, 'YYYY-MM')`.as("due_month"),
      "p.status",
      "p.expense_id",
      "p.amount",
      "p.category_id",
      "p.is_must",
      "p.payer_id",
      "p.payment_method",
      "p.deleted_at",
      sql<string | null>`to_char(e.covers_from, 'YYYY-MM')`.as("covers_from"),
      "e.covers_months",
      sql<string | null>`to_char(e.paid_on, 'YYYY-MM')`.as("paid_month"),
    ])
    .where("p.recurring_expense_id", "in", ids)
    .execute();

  return bills.map((row) => ({
    id: row.id,
    name: row.name,
    bill: {
      frequency: row.frequency as Bill["frequency"],
      counting: row.counting as Bill["counting"],
      spreadSide: row.spread_side as Bill["spreadSide"],
      isFixed: row.is_fixed,
      firstDueOn: row.first_due_on,
      endsOn: row.ends_on,
      resumesOn: row.resumes_on,
    },
    versions: versions
      .filter((version) => version.recurring_expense_id === row.id)
      .map((version) => ({
        effectiveFrom: version.effective_from,
        amount: toAgorot(version.amount),
        categoryId: version.category_id,
        isMust: version.is_must,
        payerId: version.payer_id,
        paymentMethod: version.payment_method as PaymentMethod | null,
      })),
    stored: periods
      .filter((period) => period.recurring_expense_id === row.id)
      .map((period) => {
        const paidMonths =
          period.covers_from !== null && period.covers_months !== null
            ? Array.from({ length: period.covers_months }, (_, index) =>
                addMonths(period.covers_from!, index),
              )
            : period.paid_month !== null
              ? [period.paid_month]
              : null;
        return {
          id: period.id,
          dueMonth: period.due_month,
          status: period.status as StoredPeriod["status"],
          skipped: period.deleted_at !== null,
          expenseId: period.expense_id,
          paidMonths,
          amount: period.amount === null ? null : toAgorot(period.amount),
          categoryId: period.category_id,
          isMust: period.is_must,
          payerId: period.payer_id,
          paymentMethod: period.payment_method as StoredPeriod["paymentMethod"],
        };
      }),
    deletedAt: row.deleted_at,
    deletedBy: row.deleted_by,
  }));
}

/** A bill's periods up to a month, on a day (the house's today). */
export function periodsOf(loaded: LoadedBill, upTo: Month, today: Day): BillPeriod[] {
  return billPeriods(loaded.bill, loaded.versions, loaded.stored, upTo, today);
}

/** An unpaid bill's part in a month: expected (fixed) or an estimate (variable). */
export type MonthBillPart = {
  billId: string;
  name: string;
  dueMonth: Month;
  dueOn: Day;
  amount: number;
  categoryId: string;
  isMust: boolean;
  payerId: string;
  paymentMethod: PaymentMethod | null;
  kind: "expected" | "estimate";
};

/**
 * What the house's unpaid bills count in one month (AC-2.2, AC-3.2, AC-3.5):
 * each open period's part in that month, once the month has begun. A
 * period due up to 12 months later can cover the month (spread "before"),
 * so periods are worked out that far.
 */
export function billPartsIn(
  bills: readonly LoadedBill[],
  month: Month,
  today: Day,
): MonthBillPart[] {
  return bills.flatMap((loaded) =>
    periodsOf(loaded, addMonths(month, 12), today).flatMap((period) =>
      period.counted
        .filter((part) => part.month === month)
        .map((part) => ({
          billId: loaded.id,
          name: loaded.name,
          dueMonth: period.dueMonth,
          dueOn: period.dueOn,
          amount: part.amount,
          categoryId: period.categoryId,
          isMust: period.isMust,
          payerId: period.payerId,
          paymentMethod: period.paymentMethod,
          kind: period.kind,
        })),
    ),
  );
}

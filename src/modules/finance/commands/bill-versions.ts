import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { firstDayOf, type Month } from "@/lib/months";

import type { BillVersion } from "../arithmetic/billPeriods";
import type { LoadedBill } from "../queries/loadBills";

/**
 * "From now on" for a bill (spec 003, research R7): its amount, category,
 * must, payer or payment method change from one due month on, and earlier
 * payments never change. If that month already has a version it is
 * updated; otherwise a new one starts there, copying what isn't changed from
 * the version that applied until then.
 */
export async function setBillVersionFrom(
  tx: Transaction,
  houseId: string,
  loaded: LoadedBill,
  fromMonth: Month,
  change: Partial<Omit<BillVersion, "effectiveFrom">>,
): Promise<void> {
  const sorted = [...loaded.versions].sort((a, b) =>
    a.effectiveFrom.localeCompare(b.effectiveFrom),
  );
  const current =
    sorted.filter((version) => version.effectiveFrom <= fromMonth).at(-1) ?? sorted[0];
  if (!current) return;
  const values = {
    amount: change.amount ?? current.amount,
    category_id: change.categoryId ?? current.categoryId,
    is_must: change.isMust ?? current.isMust,
    payer_id: change.payerId ?? current.payerId,
    payment_method:
      change.paymentMethod === undefined ? current.paymentMethod : change.paymentMethod,
  };
  const existing = await tx
    .selectFrom("finance.recurring_expense_versions")
    .select("id")
    .where("recurring_expense_id", "=", loaded.id)
    .where(sql<boolean>`effective_from = ${firstDayOf(fromMonth)}::date`)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (existing) {
    await tx
      .updateTable("finance.recurring_expense_versions")
      .set(values)
      .where("id", "=", existing.id)
      .execute();
  } else {
    await tx
      .insertInto("finance.recurring_expense_versions")
      .values({
        house_id: houseId,
        recurring_expense_id: loaded.id,
        effective_from: firstDayOf(fromMonth),
        ...values,
      })
      .execute();
  }
  // Keep the loaded copy in step, for callers that go on working with it.
  const kept = loaded.versions.filter((version) => version.effectiveFrom !== fromMonth);
  loaded.versions = [
    ...kept,
    {
      effectiveFrom: fromMonth,
      amount: values.amount,
      categoryId: values.category_id,
      isMust: values.is_must,
      payerId: values.payer_id,
      paymentMethod: values.payment_method,
    },
  ];
}

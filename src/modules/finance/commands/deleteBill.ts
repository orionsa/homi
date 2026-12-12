import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { firstDayOf, monthOf, todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { FinanceError } from "../errors";
import { loadBills } from "../queries/loadBills";
import { idSchema } from "../schemas";

/**
 * Deletes a recurring bill (spec 003, AC-3.10): a soft delete. Its future
 * and unpaid payments disappear everywhere at once (they're worked out from
 * the bill); the expenses it already added stay.
 */
export async function deleteBill(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const billId = idSchema.safeParse(id);
  if (!billId.success) throw new FinanceError("not-found");
  const [loaded] = await loadBills(tx, house.id, { billId: billId.data, forUpdate: true });
  if (!loaded) throw new FinanceError("not-found");
  await tx
    .updateTable("finance.recurring_expenses")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", loaded.id)
    .execute();
}

/**
 * Brings a deleted bill back (AC-3.10; research R10). It continues from
 * this month: the payments missed while it was deleted aren't added.
 */
export async function restoreBill(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const billId = idSchema.safeParse(id);
  if (!billId.success) throw new FinanceError("not-found");
  const [loaded] = await loadBills(tx, house.id, {
    billId: billId.data,
    includeDeleted: true,
    forUpdate: true,
  });
  if (!loaded || loaded.deletedAt === null) throw new FinanceError("not-found");
  await tx
    .updateTable("finance.recurring_expenses")
    .set({ deleted_at: null, resumes_on: firstDayOf(monthOf(todayIn(house.timeZone))) })
    .where("id", "=", loaded.id)
    .execute();
}

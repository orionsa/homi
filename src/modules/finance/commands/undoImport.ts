import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { checkBudgetAlerts } from "../budget-alerts";
import { requireAdult } from "../current";
import { FinanceError } from "../errors";
import { idSchema } from "../schemas";

/**
 * Undoes a whole import (spec 015, AC-5.2 to AC-5.4; research R8): the import
 * and everything of it that's still there are soft-deleted together, also
 * what was changed, tagged or refunded since. Month rows and refunds aren't
 * touched: they only count while their expense isn't deleted, as with
 * `deleteExpense`. The categories it made stay.
 *
 * Undoing it again does nothing. Another house's import is `not-found`.
 */
export async function undoImport(tx: Transaction, id: unknown): Promise<void> {
  const { house } = await requireAdult(tx);
  const importId = idSchema.safeParse(id);
  if (!importId.success) throw new FinanceError("not-found");
  // Locked first: a second undo waits here, and then finds it undone. So does
  // bringing back one of its rows (`assertImportNotUndone`).
  const found = await tx
    .selectFrom("finance.imports")
    .select("deleted_at")
    .where("id", "=", importId.data)
    .where("house_id", "=", house.id)
    .forUpdate()
    .executeTakeFirst();
  if (!found) throw new FinanceError("not-found");
  if (found.deleted_at !== null) return;

  const expenses = await tx
    .updateTable("finance.expenses")
    .set({ deleted_at: sql`now()` })
    .where("house_id", "=", house.id)
    .where("source", "=", "import")
    .where("source_id", "=", importId.data)
    .where("deleted_at", "is", null)
    .returning("category_id")
    .execute();
  await tx
    .updateTable("finance.income_entries")
    .set({ deleted_at: sql`now()` })
    .where("house_id", "=", house.id)
    .where("import_id", "=", importId.data)
    .where("deleted_at", "is", null)
    .execute();
  await tx
    .updateTable("finance.imports")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", importId.data)
    .execute();
  // Spec 009 (research R3): it only lowers spending, but every change checks,
  // and an imported expense can have been moved to this month since.
  await checkBudgetAlerts(tx, [...new Set(expenses.map((row) => row.category_id))]);
}

/**
 * Refuses, as `not-found`, bringing back one row of an import that was undone
 * (AC-5.4): to get it back, the month is imported again. Until the commit the
 * import can't be undone either.
 */
export async function assertImportNotUndone(
  tx: Transaction,
  houseId: string,
  importId: string,
): Promise<void> {
  const there = await tx
    .selectFrom("finance.imports")
    .select("id")
    .where("id", "=", importId)
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    .forShare()
    .executeTakeFirst();
  if (!there) throw new FinanceError("not-found");
}

import type { Transaction } from "@/lib/db/transaction";

import { FinanceError } from "../errors";

/**
 * A category chosen for an expense or a bill must be one of the house's
 * categories that isn't deleted. A hidden one is allowed: it stays on what
 * already uses it (AC-7.4); pickers just don't offer it.
 */
export async function assertCategoryInHouse(
  tx: Transaction,
  houseId: string,
  categoryId: string,
): Promise<void> {
  const category = await tx
    .selectFrom("finance.categories")
    .select("id")
    .where("id", "=", categoryId)
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    // Held until the change commits, so deleting it can't slip in between.
    .forShare()
    .executeTakeFirst();
  if (!category) throw new FinanceError("invalid");
}

import type { Transaction } from "@/lib/db/transaction";
import type { Month } from "@/lib/months";

import { requireAdult } from "../current";
import { firstMonthOf } from "./monthTotals";

/**
 * The house's first month with an expense or income, or null when it has none
 * (spec 011, AC-1.5): the same month the export and the dashboard's trend
 * start from, without reading the money itself. Adults only.
 */
export async function getFirstMonth(tx: Transaction): Promise<Month | null> {
  const { house } = await requireAdult(tx);
  return firstMonthOf(tx, house.id);
}

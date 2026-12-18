import type { Transaction } from "@/lib/db/transaction";

import type { MonthSummary } from "../arithmetic/summarizeMonth";
import { requireMember } from "../current";
import { monthSchema } from "../schemas";
import { monthSummaries } from "./monthTotals";

/**
 * One month at a glance (spec 003, AC-2.1–2.5; research R14): income,
 * expenses and what's left, how much of the expenses is expected or
 * estimated, by category and must or nice-to-have.
 *
 * - **Real amounts** are added up by the database: each expense's part in
 *   the month minus its share of refunds, for expenses that aren't deleted.
 * - **Unpaid bills' parts** come from the bill-periods rule (`billPartsIn`).
 * - **Income** is the month's income entries that aren't deleted.
 *
 * Since spec 009 the work is done by `monthSummaries` (queries/monthTotals.ts),
 * the same code the dashboard and its trend use (research R5). This answers
 * a month's full summary even before the house's first data, as it always
 * did (an empty month is all zeros, plus any unpaid bills).
 */
export async function getMonthSummary(tx: Transaction, month: string): Promise<MonthSummary> {
  const { house } = await requireMember(tx);
  const which = monthSchema.parse(month);
  const { summaries } = await monthSummaries(tx, house, [which]);
  return summaries.get(which)!;
}

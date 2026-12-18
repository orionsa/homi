import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import { monthOf, todayIn, type Month } from "@/lib/months";

import { trendTotals, type TrendTotals } from "../arithmetic/trend";
import { yearTotals, type YearFigures } from "../arithmetic/yearTotals";
import { requireMember } from "../current";
import { monthSummaries } from "./monthTotals";

/** A calendar year, as the year view shows it (contracts `YearView`). All in agorot. */
export type YearView = YearFigures & {
  year: number;
  /** January to December; null figures before the house's first data. */
  months: { month: Month; totals: TrendTotals | null }[];
  /**
   * The years with data: the first (null: none yet) to the last. The page's
   * picker isn't limited to it: a year outside shows gaps and zeros.
   */
  range: { first: number | null; last: number };
};

/** A year the picker can show: 2000 to 2100 is far more than a household needs. */
export const yearSchema = z.number().int().min(2000).max(2100);

/**
 * The year view (spec 009, User Story 12; research R16), for the caller's
 * house only. January to December in the house's time zone, every figure
 * the sum of its months' `monthTotals` (one read of the twelve months), so
 * the year equals its months' dashboards to the agora (SC-009).
 *
 * Months before the house's first data, and months still ahead with
 * nothing in them, have no figures (drawn as gaps, AC-12.3).
 *
 * The picker runs from the house's first year with data to this year, or
 * to a later year that already has a future-dated expense.
 */
export async function getYear(tx: Transaction, year: number): Promise<YearView> {
  const { house } = await requireMember(tx);
  const picked = yearSchema.parse(year);
  const current = monthOf(todayIn(house.timeZone));

  const months = Array.from(
    { length: 12 },
    (_, index) => `${picked}-${String(index + 1).padStart(2, "0")}`,
  );
  const { summaries, firstMonth, categoryOrder } = await monthSummaries(tx, house, months);
  // A month has data from the house's first month on; a month still ahead
  // has data only if something is in it already (AC-12.3).
  const withData = months.map((month) => {
    const summary = summaries.get(month)!;
    const before = firstMonth === null || month < firstMonth;
    const emptyAhead = month > current && summary.income === 0 && summary.expenses === 0;
    return { month, summary: before || emptyAhead ? null : summary };
  });

  // As the dashboard's month picker: on to the last month with an expense
  // row, and at least to this month.
  const latest = await sql<{ month: string | null }>`
    select to_char(max(em.month), 'YYYY-MM') as month
    from finance.expense_months em
    join finance.expenses e on e.id = em.expense_id
    where em.house_id = ${house.id} and em.deleted_at is null and e.deleted_at is null`.execute(tx);
  const lastWithData = latest.rows[0]?.month ?? null;
  const yearOf = (month: Month) => Number(month.slice(0, 4));

  return {
    year: picked,
    ...yearTotals(withData, current, categoryOrder),
    months: withData.map(({ month, summary }) => ({ month, totals: trendTotals(summary) })),
    range: {
      first: firstMonth === null ? null : yearOf(firstMonth),
      last: Math.max(yearOf(current), lastWithData === null ? 0 : yearOf(lastWithData)),
    },
  };
}

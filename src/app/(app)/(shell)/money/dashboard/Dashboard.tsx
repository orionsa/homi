import type { Dashboard as DashboardData } from "@/modules/finance";
import { BudgetBars } from "./BudgetBars";
import { CategoryPie } from "./CategoryPie";
import { chartLabels, type CategoryInfo } from "./chart-labels";
import { EmptyMonth } from "./EmptyMonth";
import { MustShare } from "./MustShare";
import { MonthTiles } from "./SummaryTiles";

/**
 * The dashboard's parts beside (on phones, above) the month's expense list
 * (spec 009, contracts/routes.md `/money`, parts 1–4): the tiles, spending
 * by category, must vs. nice-to-have, and budgets. The trend (part 5) goes
 * with the list, across its wider column (`Trend`).
 *
 * A month with no income and no spending shows "Nothing in this month yet"
 * in place of the tiles and charts (AC-3.7); its budgets still show.
 */
export async function Dashboard({
  dashboard,
  categoryOf,
}: {
  dashboard: DashboardData;
  categoryOf: (id: string) => CategoryInfo;
}) {
  const labels = await chartLabels();
  const { summary, month } = dashboard;
  const empty = summary.income === 0 && summary.expenses === 0;
  const categoryHref = (id: string) => `/money?month=${month}&category=${id}#month-expenses`;
  return (
    <>
      {empty ? (
        <EmptyMonth />
      ) : (
        <>
          <MonthTiles summary={summary} />
          <CategoryPie
            summary={summary}
            categoryOf={categoryOf}
            categoryHref={categoryHref}
            labels={labels}
          />
          <MustShare summary={summary} labels={labels} />
        </>
      )}
      <BudgetBars budgets={dashboard.budgets} categoryOf={categoryOf} labels={labels} />
    </>
  );
}

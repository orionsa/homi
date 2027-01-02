import type { Dashboard as DashboardData } from "@/modules/finance";
import { BudgetBars } from "./BudgetBars";
import { CategoryPie } from "./CategoryPie";
import { chartLabels, type CategoryInfo } from "./chart-labels";
import { monthViewHref, type MonthView } from "../month-view";
import { Comparison } from "./Comparison";
import { EmptyMonth } from "./EmptyMonth";
import { MustShare } from "./MustShare";
import { Stores } from "./Stores";
import { MonthTiles } from "./SummaryTiles";
import { Tags } from "./Tags";
import { Upcoming } from "./Upcoming";

/**
 * The dashboard's parts beside (on phones, above) the month's expense list
 * (spec 009, contracts/routes.md `/money`): the tiles, spending by category,
 * must vs. nice-to-have and budgets (parts 1–4), then stores, tags and
 * upcoming large expenses (part 6, each only when it has something), and
 * "Compared with" (part 7). The
 * trend (part 5) goes with the list, across its wider column (`Trend`).
 *
 * A month with no income and no spending shows "Nothing in this month yet"
 * in place of the tiles and charts (AC-3.7); its budgets still show.
 */
export async function Dashboard({
  dashboard,
  categoryOf,
  locale,
  withTrips,
  view,
  withSummary,
}: {
  dashboard: DashboardData;
  /** The month's address as shown, so links keep its filter and comparison. */
  view: MonthView;
  categoryOf: (id: string) => CategoryInfo;
  locale: string;
  /** Stores' trips and averages only while shopping is released (AC-5.2). */
  withTrips: boolean;
  /** The summary card above has the expenses (spec 012), so the tiles leave them out. */
  withSummary: boolean;
}) {
  const labels = await chartLabels();
  const { summary, month } = dashboard;
  const empty = summary.income === 0 && summary.expenses === 0;
  const categoryHref = (id: string) => monthViewHref(view, { category: id }, "month-expenses");
  return (
    <>
      {empty ? (
        <EmptyMonth />
      ) : (
        <>
          <MonthTiles summary={summary} withExpenses={!withSummary} />
          <CategoryPie
            categories={summary.categories}
            categoryOf={categoryOf}
            categoryHref={categoryHref}
            labels={labels}
          />
          <MustShare summary={summary} labels={labels} />
        </>
      )}
      <BudgetBars
        budgets={dashboard.budgets}
        month={month}
        categoryOf={categoryOf}
        labels={labels}
      />
      <Stores stores={dashboard.stores} withTrips={withTrips} />
      <Tags tags={dashboard.tags} />
      <Upcoming upcoming={dashboard.upcoming} locale={locale} />
      <Comparison dashboard={dashboard} categoryOf={categoryOf} locale={locale} view={view} />
    </>
  );
}

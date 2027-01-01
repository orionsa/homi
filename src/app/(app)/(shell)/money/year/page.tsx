import { getLocale, getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatMoney } from "@/lib/format";
import { monthOf, todayIn } from "@/lib/months";
import { requireReleased } from "@/lib/release";
import { addMissingIncome, getYear, listCategories, yearSchema } from "@/modules/finance";
import {
  Card,
  MoneyRow,
  PeriodSwitcher,
  RowList,
  SectionTitle,
  ShareBar,
  SummaryTiles,
  TrendChart,
} from "@/ui";

import { chartLabels, monthLabels } from "../dashboard/chart-labels";
import { MoneyScreen } from "../MoneyScreen";
import { categoryNamer, moneyPage } from "../money-server";

/**
 * The year at a glance (spec 009, User Story 12; contracts/routes.md
 * `/money/year?year=YYYY`): a calendar year (this year by default) with a
 * year picker; its income, expenses and what's left with how much is
 * estimated or expected; the twelve months side by side, each opening the
 * dashboard on its month; must vs. nice-to-have; and each category's year
 * total and monthly average, largest first, each opening its page on the
 * year's last month with data. Every figure is the sum of its months'.
 * Reached from "Year" beside the month picker; money's section bar shows
 * Month. Behind `finance` and `dashboard`.
 */
export default async function YearPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string | string[] }>;
}) {
  const { user, house } = await moneyPage();
  await requireReleased("dashboard");
  const query = await searchParams;
  const thisYear = Number(monthOf(todayIn(house.timeZone)).slice(0, 4));
  const asked = yearSchema.safeParse(typeof query.year === "string" ? Number(query.year) : NaN);
  const year = asked.success ? asked.data : thisYear;
  const t = await getTranslations("money");
  const locale = await getLocale();
  const nameOf = await categoryNamer();
  const labels = await chartLabels();
  const { view, categories } = await withUserTransaction(user, async (tx) => {
    // First, so the year has this month's recurring income (spec 003, AC-4.2).
    await addMissingIncome(tx);
    return {
      view: await getYear(tx, year),
      categories: await listCategories(tx, { includeHidden: true }),
    };
  });
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const notYetReal = view.totals.expected + view.totals.estimated;
  const current = monthOf(todayIn(house.timeZone));
  const withData = view.months.filter((each) => each.totals !== null);
  // A category opens its page on the year's last month with data so far.
  const lastMonth =
    withData.filter((each) => each.month <= current).at(-1)?.month ??
    withData.at(-1)?.month ??
    `${year}-12`;

  return (
    <MoneyScreen title={t("year.title")} section="month" back="/money">
      <PeriodSwitcher
        title={String(year)}
        previousHref={`/money/year?year=${Math.max(2000, year - 1)}`}
        nextHref={`/money/year?year=${Math.min(2100, year + 1)}`}
        label={t("year.picker")}
        previousLabel={t("year.previous")}
        nextLabel={t("year.next")}
      />
      <SummaryTiles
        income={view.totals.income}
        expenses={view.totals.expenses}
        left={view.totals.left}
        labels={{
          income: t("summary.income"),
          expenses: t("summary.expenses"),
          left: t("year.saved"),
        }}
        expensesNote={
          notYetReal > 0 ? t("summary.notYetReal", { amount: formatMoney(notYetReal) }) : undefined
        }
      />
      <Card as="section" labelledBy="year-months">
        <div className="flex flex-col gap-2">
          <SectionTitle id="year-months">{t("year.months")}</SectionTitle>
          <TrendChart
            {...labels.trend}
            label={t("year.monthsLabel", { year })}
            months={view.months.map((each) => ({
              key: each.month,
              ...monthLabels(each.month, locale),
              href: `/money?month=${each.month}`,
              totals: each.totals,
            }))}
            labels={{
              income: t("summary.income"),
              expenses: t("summary.expenses"),
              estimate: labels.estimate,
              left: t("summary.left"),
            }}
          />
        </div>
      </Card>
      <Card as="section" labelledBy="must-or-nice">
        <div className="flex flex-col gap-2">
          <SectionTitle id="must-or-nice">{t("mustOrNice")}</SectionTitle>
          <ShareBar
            label={t("mustOrNice")}
            parts={[
              { label: t("status.must"), amount: view.totals.must },
              { label: t("status.niceToHave"), amount: view.totals.niceToHave },
            ]}
            labels={labels.share}
          />
        </div>
      </Card>
      {view.categories.length > 0 ? (
        <Card as="section" labelledBy="year-categories">
          <div className="flex flex-col gap-2">
            <SectionTitle id="year-categories">{t("byCategory")}</SectionTitle>
            <RowList lines={false}>
              {view.categories.map((row) => {
                const category = categoryById.get(row.categoryId);
                return (
                  <li key={row.categoryId} data-category={row.categoryId}>
                    <MoneyRow
                      amount={row.total}
                      label={category ? nameOf(category) : ""}
                      emoji={category?.emoji}
                      detail={
                        row.average === null
                          ? undefined
                          : t("year.average", { amount: formatMoney(row.average) })
                      }
                      href={`/money/categories/${row.categoryId}?month=${lastMonth}`}
                    />
                  </li>
                );
              })}
            </RowList>
          </div>
        </Card>
      ) : null}
    </MoneyScreen>
  );
}

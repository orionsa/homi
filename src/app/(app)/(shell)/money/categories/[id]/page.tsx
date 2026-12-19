import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatMoney, formatMonth } from "@/lib/format";
import { isMonth, monthOf, todayIn } from "@/lib/months";
import { requireReleased } from "@/lib/release";
import { getCategoryHistory, isFinanceError, listCategories } from "@/modules/finance";
import { Card, isCategoryColor, Text, TrendChart } from "@/ui";

import { chartLabels, monthLabels } from "../../dashboard/chart-labels";
import { MoneyScreen } from "../../MoneyScreen";
import { categoryNamer, moneyPage } from "../../money-server";

/**
 * One category over time (spec 009, User Story 10; contracts/routes.md
 * `/money/categories/[id]?month=YYYY-MM`): its total for each of the 12
 * months ending at `month` (this month by default) as columns, the
 * estimated part hatched, the budget that applied each month as a line, the
 * months over budget marked in words, and the 12 months' total and monthly
 * average. Each column opens that month's list filtered to the category.
 * Opened from a budget bar and from "Over time" beside the list's category
 * filter. Behind `finance` and `dashboard`; a deleted or unknown category is
 * "page not found".
 */
export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const { user, house } = await moneyPage();
  await requireReleased("dashboard");
  const { id } = await params;
  const query = await searchParams;
  const month =
    typeof query.month === "string" && isMonth(query.month)
      ? query.month
      : monthOf(todayIn(house.timeZone));
  const t = await getTranslations("money.categoryPage");
  const locale = await getLocale();
  const nameOf = await categoryNamer();
  const labels = await chartLabels();
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      return {
        history: await getCategoryHistory(tx, id, month),
        categories: await listCategories(tx, { includeHidden: true }),
      };
    } catch (error) {
      if (isFinanceError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!loaded) notFound();
  const { history, categories } = loaded;
  const category = categories.find((each) => each.id === history.categoryId);
  if (!category) notFound();
  const name = nameOf(category);
  const overMonths = history.months.filter(
    (each) => each.total !== null && each.budget !== null && each.total > each.budget,
  );

  return (
    <MoneyScreen title={name} section="month" back={`/money?month=${month}`}>
      {history.hidden ? <Text tone="muted">{t("hidden")}</Text> : null}
      <Card as="section" labelledBy="category-months">
        <div className="flex flex-col gap-3">
          <Text variant="subtitle" as="h2" id="category-months">
            {t("months")}
          </Text>
          <TrendChart
            {...labels.trend}
            mode="single"
            label={t("chartLabel", { name })}
            color={isCategoryColor(category.color) ? category.color : "accent"}
            months={history.months.map((each) => ({
              key: each.month,
              ...monthLabels(each.month, locale),
              href: `/money?month=${each.month}&category=${history.categoryId}#month-expenses`,
              value: each.total === null ? null : { amount: each.total, estimate: each.notYetReal },
              reference: each.budget,
            }))}
            labels={{
              value: name,
              estimate: labels.estimate,
              reference: labels.budget,
              over: labels.overBudget,
            }}
          />
          {overMonths.length > 0 ? (
            <Text id="category-over">
              {t("overIn", {
                months: overMonths.map((each) => formatMonth(each.month, locale)).join(", "),
              })}
            </Text>
          ) : null}
        </div>
      </Card>
      <Card as="section" labelledBy="category-figures">
        <div className="flex flex-col gap-2">
          <Text variant="subtitle" as="h2" id="category-figures">
            {t("figures")}
          </Text>
          <dl className="flex flex-col gap-2">
            {(
              [
                ["total", history.total],
                ["average", history.average],
              ] as const
            ).map(([key, amount]) => (
              <div key={key} className="flex items-center justify-between gap-3">
                <dt>
                  <Text tone="muted">{t(key)}</Text>
                </dt>
                <dd>
                  <Text weight="medium">
                    {amount === null ? t("noAverage") : <bdi dir="ltr">{formatMoney(amount)}</bdi>}
                  </Text>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>
    </MoneyScreen>
  );
}

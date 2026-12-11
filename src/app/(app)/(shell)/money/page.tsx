import { getLocale, getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay, formatMoney } from "@/lib/format";
import { isMonth, monthOf, todayIn } from "@/lib/months";
import { photoUrl } from "@/lib/photos/paths";
import {
  getMonthSummary,
  listCategories,
  listBillsNeedingPayer,
  listMonthExpenses,
  listWaitingBills,
} from "@/modules/finance";
import {
  ArrowLeft,
  Banknote,
  Button,
  Card,
  EmptyState,
  isMemberColor,
  MoneyRow,
  MonthSwitcher,
  Plus,
  SummaryTiles,
  Text,
  type MoneyRowStatus,
} from "@/ui";

import { NeedPayer } from "./bills/NeedPayer";
import { WaitingBills } from "./bills/WaitingBills";
import { categoryNamer, moneyPage } from "./money-server";

/**
 * The money screen for one month (spec 003; contracts/routes.md
 * `/money?month=YYYY-MM`): the month (this month in the house's time zone
 * by default, previous and next) and, from the top:
 *
 * - income, expenses and what's left, how much is estimated or expected,
 *   "includes estimates" (AC-2.1, AC-2.3);
 * - must and nice-to-have (AC-2.5), and "By category", largest first
 *   (AC-2.4); tapping a category shows only its expenses (`&category=<id>`);
 * - the month's expenses, newest date first, unpaid bills marked "expected"
 *   or "estimate" (AC-1.5).
 */
export default async function MoneyPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string | string[]; category?: string | string[] }>;
}) {
  const { user, house } = await moneyPage();
  const params = await searchParams;
  const thisMonth = monthOf(todayIn(house.timeZone));
  const month =
    typeof params.month === "string" && isMonth(params.month) ? params.month : thisMonth;
  const t = await getTranslations("money");
  const locale = await getLocale();
  const nameOf = await categoryNamer();

  const { items, categories, summary, waiting, needPayer } = await withUserTransaction(
    user,
    async (tx) => ({
      items: await listMonthExpenses(tx, month),
      categories: await listCategories(tx, { includeHidden: true }),
      summary: await getMonthSummary(tx, month),
      waiting: await listWaitingBills(tx),
      needPayer: await listBillsNeedingPayer(tx),
    }),
  );
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const chosen =
    typeof params.category === "string" && categoryById.has(params.category)
      ? params.category
      : null;
  const shown = chosen ? items.filter((item) => item.categoryId === chosen) : items;

  const monthHref = (other: string) => `/money?month=${other}`;
  const categoryHref = (id: string) => `/money?month=${month}&category=${id}#month-expenses`;
  const here = chosen ? `/money?month=${month}&category=${chosen}` : monthHref(month);
  const notYetReal = summary.expected + summary.estimated;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div className="flex items-center justify-between gap-2">
        <Button href="/" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
        <div className="flex flex-wrap justify-end gap-1">
          <Button href={`/money/income?month=${month}`} variant="ghost" size="sm">
            {t("incomeLink")}
          </Button>
          <Button href="/money/tags" variant="ghost" size="sm">
            {t("tagsLink")}
          </Button>
          <Button href="/money/bills" variant="ghost" size="sm">
            {t("billsLink")}
          </Button>
          <Button href="/money/settings" variant="ghost" size="sm">
            {t("settings")}
          </Button>
        </div>
      </div>
      <Text variant="title" as="h1">
        {t("title")}
      </Text>
      <MonthSwitcher
        month={month}
        locale={locale}
        hrefFor={monthHref}
        label={t("month")}
        previousLabel={t("previousMonth")}
        nextLabel={t("nextMonth")}
      />
      <SummaryTiles
        income={summary.income}
        expenses={summary.expenses}
        left={summary.left}
        labels={{
          income: t("summary.income"),
          expenses: t("summary.expenses"),
          left: t("summary.left"),
        }}
        expensesNote={
          notYetReal > 0 ? t("summary.notYetReal", { amount: formatMoney(notYetReal) }) : undefined
        }
        estimatesMark={summary.includesEstimates ? t("summary.includesEstimates") : undefined}
      />
      <Button href={`/money/expenses/new?back=${encodeURIComponent(here)}`} icon={Plus} fullWidth>
        {t("addExpense")}
      </Button>

      <Card as="section" labelledBy="must-or-nice">
        <div className="flex flex-col gap-2">
          <Text variant="subtitle" as="h2" id="must-or-nice">
            {t("mustOrNice")}
          </Text>
          <dl className="flex flex-col gap-1">
            {(
              [
                ["status.must", summary.must],
                ["status.niceToHave", summary.niceToHave],
              ] as const
            ).map(([label, amount]) => (
              <div key={label} className="flex items-center justify-between gap-3">
                <dt>
                  <Text>{t(label)}</Text>
                </dt>
                <dd>
                  <Text weight="medium">
                    <bdi dir="ltr">{formatMoney(amount)}</bdi>
                  </Text>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>

      {summary.categories.length > 0 ? (
        <Card as="section" labelledBy="by-category">
          <div className="flex flex-col gap-2">
            <Text variant="subtitle" as="h2" id="by-category">
              {t("byCategory")}
            </Text>
            <ul className="flex flex-col">
              {summary.categories.map((total) => {
                const category = categoryById.get(total.categoryId);
                const name = category ? nameOf(category) : "";
                return (
                  <li key={total.categoryId}>
                    <MoneyRow
                      amount={total.total}
                      label={name}
                      emoji={category?.emoji}
                      statuses={
                        total.notYetReal > 0
                          ? [
                              {
                                label: t("summary.notYetReal", {
                                  amount: formatMoney(total.notYetReal),
                                }),
                                tone: "estimate",
                              },
                            ]
                          : []
                      }
                      href={categoryHref(total.categoryId)}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        </Card>
      ) : null}

      <WaitingBills bills={waiting} back={here} />
      <NeedPayer bills={needPayer} />

      <section className="flex flex-col gap-3" aria-labelledby="month-expenses">
        <Text variant="subtitle" as="h2" id="month-expenses">
          {t("listTitle")}
        </Text>
        {chosen ? (
          <div className="flex flex-wrap items-center gap-2">
            <Text tone="muted">
              {t("showingCategory", { name: nameOf(categoryById.get(chosen)!) })}
            </Text>
            <Button href={`${monthHref(month)}#month-expenses`} size="sm" variant="secondary">
              {t("allCategories")}
            </Button>
          </div>
        ) : null}
        {shown.length === 0 ? (
          <EmptyState icon={Banknote} title={chosen ? t("listEmptyFiltered") : t("listEmpty")} />
        ) : (
          <ul className="flex flex-col">
            {shown.map((item) => {
              const category = categoryById.get(item.categoryId);
              const categoryName = category ? nameOf(category) : "";
              const statuses: MoneyRowStatus[] = [];
              if (item.kind === "bill") {
                statuses.push(
                  item.status === "expected"
                    ? { label: t("status.expected"), tone: "info" }
                    : { label: t("status.estimate"), tone: "estimate" },
                );
              }
              if (!item.isMust) statuses.push({ label: t("status.niceToHave"), tone: "neutral" });
              if (item.kind === "expense" && item.refunded) {
                statuses.push({ label: t("status.refunded"), tone: "success" });
              }
              if (item.payer?.former) {
                statuses.push({ label: t("status.formerMember"), tone: "neutral" });
              }
              return (
                <li key={item.id}>
                  <MoneyRow
                    amount={item.amount}
                    label={item.description ?? categoryName}
                    detail={`${formatDay(item.paidOn)} · ${categoryName}`}
                    emoji={category?.emoji}
                    person={
                      item.payer
                        ? {
                            name: item.payer.name,
                            color: isMemberColor(item.payer.color) ? item.payer.color : 1,
                            photoUrl: photoUrl(item.payer.photoPath),
                          }
                        : undefined
                    }
                    statuses={statuses}
                    href={
                      item.kind === "bill"
                        ? `/money/bills/${item.billId}/${item.dueMonth}`
                        : `/money/expenses/${item.id}`
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}

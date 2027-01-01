import { getLocale, getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay } from "@/lib/format";
import { getDesign } from "@/lib/look";
import { isMonth, monthOf, todayIn } from "@/lib/months";
import { photoUrl } from "@/lib/photos/paths";
import { isReleased } from "@/lib/release";
import {
  addMissingIncome,
  getDashboard,
  listCategories,
  listBillsNeedingPayer,
  listMonthExpenses,
  listWaitingBills,
} from "@/modules/finance";
import { listMembers } from "@/modules/identity";
import {
  Banknote,
  Button,
  Columns,
  EmptyState,
  isCategoryColor,
  isMemberColor,
  ListSection,
  MoneyRow,
  type MoneyRowStatus,
  MonthSwitcher,
  RowList,
  Text,
} from "@/ui";

import { MoneySummary } from "../summary/MoneySummary";
import { NeedPayer } from "./bills/NeedPayer";
import { Dashboard } from "./dashboard/Dashboard";
import { Trend } from "./dashboard/Trend";
import { WaitingBills } from "./bills/WaitingBills";
import { categoryNamer, moneyPage } from "./money-server";
import { memberLabeler } from "./member-label";
import { MoneyScreen } from "./MoneyScreen";
import { monthViewHref, type MonthView } from "./month-view";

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
 *
 * Spec 006 (AC-2.3): from 1024 px the list sits beside the totals, "must or
 * nice", "by category" and bills waiting; on phones the totals come first.
 * Adding an expense is the frame's "+".
 *
 * Spec 009 (T011; contracts/routes.md `/money`): the dashboard takes the
 * month summary's place: the tiles, the pie, must vs. nice-to-have and
 * budgets in the side column, and the trend above the list in the wide one.
 * Since T020 it's drawn whenever money is released; spec 003's old summary
 * is gone (research R11). The links to the dashboard's own pages (the year,
 * a category over time) still follow the `dashboard` switch.
 *
 * Spec 012 (AC-3.5): in the new look the summary card opens the screen, under
 * the month switcher, and the tiles are the other two figures.
 */
export default async function MoneyPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string | string[];
    category?: string | string[];
    compare?: string | string[];
  }>;
}) {
  const { user, house } = await moneyPage();
  const params = await searchParams;
  const thisMonth = monthOf(todayIn(house.timeZone));
  const month =
    typeof params.month === "string" && isMonth(params.month) ? params.month : thisMonth;
  const t = await getTranslations("money");
  const locale = await getLocale();
  const nameOf = await categoryNamer();
  const withDashboard = await isReleased("dashboard");
  const inNewLook = (await getDesign()).kind === "look";
  const withShopping = await isReleased("shopping");

  const { items, categories, dashboard, waiting, needPayer, members } = await withUserTransaction(
    user,
    async (tx) => {
      // Spec 009 (AC-9.2): `&compare=year` compares with the same month last year.
      const compare = params.compare === "year" ? "year" : "month";
      // First, so the balance has this month's recurring income (spec 003, AC-4.2).
      await addMissingIncome(tx);
      return {
        items: await listMonthExpenses(tx, month),
        categories: await listCategories(tx, { includeHidden: true }),
        dashboard: await getDashboard(tx, month, compare),
        waiting: await listWaitingBills(tx),
        needPayer: await listBillsNeedingPayer(tx),
        members: await listMembers(tx),
      };
    },
  );
  // Spec 006 (AC-4.1): the payer's first name next to their avatar.
  const labelOf = memberLabeler(members);
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const chosen =
    typeof params.category === "string" && categoryById.has(params.category)
      ? params.category
      : null;
  const shown = chosen ? items.filter((item) => item.categoryId === chosen) : items;

  // Moving between months keeps the filter and the comparison (owner, 2026-12-19).
  const view: MonthView = {
    month,
    category: chosen,
    compare: params.compare === "year" ? "year" : "month",
  };
  const monthHref = (other: string) => monthViewHref(view, { month: other });
  const here = monthViewHref(view);
  const categoryOf = (id: string) => {
    const category = categoryById.get(id);
    return {
      name: category ? nameOf(category) : "",
      color: category && isCategoryColor(category.color) ? category.color : ("muted" as const),
    };
  };

  return (
    <MoneyScreen title={t("title")} section="month">
      <MonthSwitcher
        month={month}
        locale={locale}
        hrefFor={monthHref}
        label={t("month")}
        previousLabel={t("previousMonth")}
        nextLabel={t("nextMonth")}
      />
      {inNewLook ? <MoneySummary dashboard={dashboard} /> : null}
      {withDashboard ? (
        <div className="flex justify-end">
          <Button href={`/money/year?year=${month.slice(0, 4)}`} size="sm" variant="secondary">
            {t("year.link")}
          </Button>
        </div>
      ) : null}
      <Columns
        asideFirstOnPhones
        main={
          <>
            <Trend trend={dashboard.trend} locale={locale} view={view} />
            <ListSection title={t("listTitle")} id="month-expenses" gap="md">
              {chosen ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Text tone="muted">
                    {t("showingCategory", { name: nameOf(categoryById.get(chosen)!) })}
                  </Text>
                  <Button
                    href={monthViewHref(view, { category: null }, "month-expenses")}
                    size="sm"
                    variant="secondary"
                  >
                    {t("allCategories")}
                  </Button>
                  {withDashboard ? (
                    <Button
                      href={`/money/categories/${chosen}?month=${month}`}
                      size="sm"
                      variant="secondary"
                    >
                      {t("categoryPage.overTime")}
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {shown.length === 0 ? (
                <EmptyState
                  icon={Banknote}
                  title={chosen ? t("listEmptyFiltered") : t("listEmpty")}
                />
              ) : (
                <RowList lines={false}>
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
                    if (!item.isMust)
                      statuses.push({ label: t("status.niceToHave"), tone: "neutral" });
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
                                  label: labelOf({ id: item.paidBy, name: item.payer.name }),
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
                </RowList>
              )}
            </ListSection>
          </>
        }
        aside={
          <>
            <Dashboard
              dashboard={dashboard}
              categoryOf={categoryOf}
              locale={locale}
              withTrips={withShopping}
              view={view}
              withSummary={inNewLook}
            />
            <WaitingBills bills={waiting} back={here} />
            <NeedPayer bills={needPayer} />
          </>
        }
      />
    </MoneyScreen>
  );
}

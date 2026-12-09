import { getLocale, getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay } from "@/lib/format";
import { isMonth, monthOf, todayIn } from "@/lib/months";
import { photoUrl } from "@/lib/photos/paths";
import { listCategories, listMonthExpenses } from "@/modules/finance";
import {
  ArrowLeft,
  Banknote,
  Button,
  EmptyState,
  isMemberColor,
  MoneyRow,
  MonthSwitcher,
  Plus,
  Text,
  type MoneyRowStatus,
} from "@/ui";

import { categoryNamer, moneyPage } from "./money-server";

/**
 * The money screen for one month (spec 003, AC-1.5; contracts/routes.md
 * `/money?month=YYYY-MM`): the month (this month in the house's time zone
 * by default, previous and next), "+ Expense", and the month's expenses,
 * newest date first, which can be narrowed to one category
 * (`&category=<id>`).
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

  const { expenses, categories } = await withUserTransaction(user, async (tx) => ({
    expenses: await listMonthExpenses(tx, month),
    categories: await listCategories(tx, { includeHidden: true }),
  }));
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const chosen =
    typeof params.category === "string" && categoryById.has(params.category)
      ? params.category
      : null;
  const shown = chosen ? expenses.filter((expense) => expense.categoryId === chosen) : expenses;
  // The filter offers the categories that have expenses this month, in the house's order.
  const used = categories.filter((category) =>
    expenses.some((expense) => expense.categoryId === category.id),
  );

  const monthHref = (other: string) => `/money?month=${other}`;
  const here = chosen ? `/money?month=${month}&category=${chosen}` : monthHref(month);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div className="flex items-center justify-between gap-2">
        <Button href="/" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
        <Button href="/money/settings" variant="ghost" size="sm">
          {t("settings")}
        </Button>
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
      <Button href={`/money/expenses/new?back=${encodeURIComponent(here)}`} icon={Plus} fullWidth>
        {t("addExpense")}
      </Button>

      <section className="flex flex-col gap-3" aria-labelledby="month-expenses">
        <Text variant="subtitle" as="h2" id="month-expenses">
          {t("listTitle")}
        </Text>
        {used.length > 1 || chosen ? (
          <nav aria-label={t("filterLabel")} className="flex flex-wrap gap-2">
            <Button href={monthHref(month)} size="sm" variant={chosen ? "secondary" : "primary"}>
              {t("allCategories")}
            </Button>
            {used.map((category) => (
              <Button
                key={category.id}
                href={`/money?month=${month}&category=${category.id}`}
                size="sm"
                variant={chosen === category.id ? "primary" : "secondary"}
              >
                {`${category.emoji} ${nameOf(category)}`}
              </Button>
            ))}
          </nav>
        ) : null}
        {shown.length === 0 ? (
          <EmptyState icon={Banknote} title={chosen ? t("listEmptyFiltered") : t("listEmpty")} />
        ) : (
          <ul className="flex flex-col">
            {shown.map((expense) => {
              const category = categoryById.get(expense.categoryId);
              const categoryName = category ? nameOf(category) : "";
              const statuses: MoneyRowStatus[] = [];
              if (!expense.isMust)
                statuses.push({ label: t("status.niceToHave"), tone: "neutral" });
              if (expense.refunded) statuses.push({ label: t("status.refunded"), tone: "success" });
              if (expense.payer?.former) {
                statuses.push({ label: t("status.formerMember"), tone: "neutral" });
              }
              return (
                <li key={expense.id}>
                  <MoneyRow
                    amount={expense.amount}
                    label={expense.description ?? categoryName}
                    detail={`${formatDay(expense.paidOn)} · ${categoryName}`}
                    emoji={category?.emoji}
                    person={
                      expense.payer
                        ? {
                            name: expense.payer.name,
                            color: isMemberColor(expense.payer.color) ? expense.payer.color : 1,
                            photoUrl: photoUrl(expense.payer.photoPath),
                          }
                        : undefined
                    }
                    statuses={statuses}
                    href={`/money/expenses/${expense.id}`}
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

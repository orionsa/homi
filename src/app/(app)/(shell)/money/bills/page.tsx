import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay } from "@/lib/format";
import { billsByCategory, listBills, listCategories } from "@/modules/finance";
import {
  Banknote,
  Button,
  Columns,
  EmptyState,
  isCategoryColor,
  ListSection,
  MoneyRow,
  Plus,
  RowList,
  Text,
} from "@/ui";

import { CategoryPie } from "../dashboard/CategoryPie";
import { chartLabels } from "../dashboard/chart-labels";
import { MoneyScreen } from "../MoneyScreen";

import { categoryNamer, moneyPage } from "../money-server";
import { billText } from "./bill-text";

/**
 * Recurring bills (spec 003, AC-3.11; contracts/routes.md `/money/bills`):
 * every bill with its amount (a variable bill's latest estimate), how often,
 * the next payment date and whether it's fixed or variable.
 *
 * Beside the list (on phones, above it), what the bills cost per month by
 * category, as on the month's screen; tapping a category shows only its bills
 * (`?category=<id>`) (the product owner, 2027-01-02).
 */
export default async function BillsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string | string[] }>;
}) {
  const { user } = await moneyPage();
  const params = await searchParams;
  const { t, billStatuses } = await billText();
  const nameOf = await categoryNamer();
  const labels = await chartLabels();
  const { bills, categories } = await withUserTransaction(user, async (tx) => ({
    bills: await listBills(tx),
    categories: await listCategories(tx, { includeHidden: true }),
  }));
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const chosen =
    typeof params.category === "string" ? categoryById.get(params.category) : undefined;
  const shown = chosen ? bills.filter((bill) => bill.categoryId === chosen.id) : bills;
  const categoryOf = (id: string) => {
    const category = categoryById.get(id);
    return {
      name: category ? nameOf(category) : "",
      color: category && isCategoryColor(category.color) ? category.color : ("muted" as const),
    };
  };
  return (
    <MoneyScreen title={t("bills.title")} section="bills">
      <Button href="/money/bills/new" icon={Plus} fullWidth>
        {t("bills.add")}
      </Button>
      {bills.length === 0 ? (
        <EmptyState icon={Banknote} title={t("bills.empty")} description={t("bills.emptyText")} />
      ) : (
        <Columns
          asideFirstOnPhones
          main={
            <div id="bills-list">
              <ListSection label={t("bills.title")} gap="md">
                {chosen ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Text tone="muted">{t("showingCategory", { name: nameOf(chosen) })}</Text>
                    <Button href="/money/bills" size="sm" variant="secondary">
                      {t("allCategories")}
                    </Button>
                  </div>
                ) : null}
                {shown.length === 0 ? (
                  <EmptyState icon={Banknote} title={t("bills.emptyFiltered")} />
                ) : (
                  <RowList lines={false}>
                    {shown.map((bill) => (
                      <li key={bill.id}>
                        <MoneyRow
                          amount={bill.amount}
                          label={bill.name}
                          emoji={categoryById.get(bill.categoryId)?.emoji}
                          detail={`${t(`bills.frequencies.${bill.frequency}`)} · ${
                            bill.nextDueOn
                              ? t("bills.next", { date: formatDay(bill.nextDueOn) })
                              : t("bills.ended")
                          }`}
                          statuses={billStatuses(bill)}
                          href={`/money/bills/${bill.id}`}
                        />
                      </li>
                    ))}
                  </RowList>
                )}
              </ListSection>
            </div>
          }
          aside={
            <CategoryPie
              categories={billsByCategory(bills)}
              categoryOf={categoryOf}
              categoryHref={(id) => `/money/bills?category=${id}#bills-list`}
              label={t("bills.pieLabel")}
              note={t("bills.pieNote")}
              labels={labels}
            />
          }
        />
      )}
    </MoneyScreen>
  );
}

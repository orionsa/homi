import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay } from "@/lib/format";
import { listBills, listCategories } from "@/modules/finance";
import { ArrowLeft, Banknote, Button, EmptyState, MoneyRow, Plus, Text } from "@/ui";

import { moneyPage } from "../money-server";
import { billText } from "./bill-text";

/**
 * Recurring bills (spec 003, AC-3.11; contracts/routes.md `/money/bills`):
 * every bill with its amount (a variable bill's latest estimate), how often,
 * the next payment date and whether it's fixed or variable.
 */
export default async function BillsPage() {
  const { user } = await moneyPage();
  const { t, billStatuses } = await billText();
  const { bills, categories } = await withUserTransaction(user, async (tx) => ({
    bills: await listBills(tx),
    categories: await listCategories(tx, { includeHidden: true }),
  }));
  const emojiOf = new Map(categories.map((category) => [category.id, category.emoji]));
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href="/money" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <Text variant="title" as="h1">
        {t("bills.title")}
      </Text>
      <Button href="/money/bills/new" icon={Plus} fullWidth>
        {t("bills.add")}
      </Button>
      {bills.length === 0 ? (
        <EmptyState icon={Banknote} title={t("bills.empty")} description={t("bills.emptyText")} />
      ) : (
        <ul className="flex flex-col">
          {bills.map((bill) => (
            <li key={bill.id}>
              <MoneyRow
                amount={bill.amount}
                label={bill.name}
                emoji={emojiOf.get(bill.categoryId)}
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
        </ul>
      )}
    </main>
  );
}

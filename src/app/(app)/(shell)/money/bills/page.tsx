import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay } from "@/lib/format";
import { listBills, listCategories } from "@/modules/finance";
import { Banknote, Button, EmptyState, ListSection, MoneyRow, Plus, RowList } from "@/ui";

import { MoneyScreen } from "../MoneyScreen";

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
    <MoneyScreen title={t("bills.title")} section="bills">
      <Button href="/money/bills/new" icon={Plus} fullWidth>
        {t("bills.add")}
      </Button>
      {bills.length === 0 ? (
        <EmptyState icon={Banknote} title={t("bills.empty")} description={t("bills.emptyText")} />
      ) : (
        <ListSection>
          <RowList lines={false}>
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
          </RowList>
        </ListSection>
      )}
    </MoneyScreen>
  );
}

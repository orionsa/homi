import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay, formatMoney } from "@/lib/format";
import { getBill, isFinanceError, listCategories } from "@/modules/finance";
import { ArrowLeft, Button, Card, Chip, MoneyRow, Text } from "@/ui";

import { categoryNamer, moneyPage } from "../../money-server";
import { billText } from "../bill-text";

/**
 * One recurring bill (spec 003; contracts/routes.md `/money/bills/[id]`):
 * its settings and its payments, the last year's and the next two, each
 * with its status. Another house's bill, a deleted one or an unknown id:
 * "page not found".
 */
export default async function BillPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await moneyPage();
  const { id } = await params;
  const { t, monthsText, billStatuses, periodStatuses } = await billText();
  const nameOf = await categoryNamer();
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      return {
        bill: await getBill(tx, id),
        categories: await listCategories(tx, { includeHidden: true }),
      };
    } catch (error) {
      if (isFinanceError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!loaded) notFound();
  const { bill, categories } = loaded;
  const category = categories.find((each) => each.id === bill.categoryId);

  const facts: [string, string][] = [
    [t("bills.amount"), formatMoney(bill.amount)],
    [t("category"), category ? `${category.emoji} ${nameOf(category)}` : ""],
    [t("bills.frequency"), t(`bills.frequencies.${bill.frequency}`)],
    [t("bills.counting"), t(`bills.countings.${bill.counting}`)],
    ...(bill.spreadSide
      ? [[t("bills.spreadSide"), t(`bills.spreadSides.${bill.spreadSide}`)] as [string, string]]
      : []),
    [t("expense.paidBy"), bill.payer?.name ?? ""],
    [t("expense.paymentMethod"), t(`paymentMethods.${bill.paymentMethod ?? "none"}`)],
    [t("bills.firstDueOn"), formatDay(bill.firstDueOn)],
    ...(bill.endsOn ? [[t("bills.endsOn"), formatDay(bill.endsOn)] as [string, string]] : []),
  ];

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href="/money/bills" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        <Text variant="title" as="h1" userText>
          {bill.name}
        </Text>
        <Text tone="muted">
          {bill.nextDueOn ? t("bills.next", { date: formatDay(bill.nextDueOn) }) : t("bills.ended")}
        </Text>
      </div>
      <Card>
        <dl className="flex flex-col gap-2">
          {facts.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-3">
              <dt>
                <Text tone="muted">{label}</Text>
              </dt>
              <dd className="text-end">
                <Text userText>{value}</Text>
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex flex-wrap gap-1">
          {billStatuses(bill).map((status) => (
            <Chip key={status.label} tone={status.tone}>
              {status.label}
            </Chip>
          ))}
        </div>
      </Card>
      <section className="flex flex-col gap-2" aria-labelledby="bill-payments">
        <Text variant="subtitle" as="h2" id="bill-payments">
          {t("bills.payments")}
        </Text>
        <ul className="flex flex-col">
          {[...bill.periods].reverse().map((period) => (
            <li key={period.dueMonth}>
              <MoneyRow
                amount={period.amount}
                label={t("bills.paymentLabel", { date: formatDay(period.dueOn) })}
                detail={t("bills.covers", { months: monthsText(period.months) })}
                statuses={periodStatuses(period)}
                href={`/money/bills/${bill.id}/${period.dueMonth}`}
              />
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

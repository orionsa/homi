import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay, formatMoney, formatMonth } from "@/lib/format";
import { addMonths, todayIn } from "@/lib/months";
import { getBillPeriod, isFinanceError } from "@/modules/finance";
import { ArrowLeft, Button, Card, Chip, Text } from "@/ui";

import { expenseFormData } from "../../../expenses/form-data";
import { moneyPage } from "../../../money-server";
import { billText } from "../../bill-text";
import { ChangeBillForm } from "../ChangeBillForm";
import { ConfirmForm } from "./ConfirmForm";
import { SkipPeriod } from "./SkipPeriod";

/**
 * One payment of a bill, by its due month (spec 003, AC-3.3, AC-3.7;
 * contracts/routes.md `/money/bills/[id]/[YYYY-MM]`). Fixed: "Paid", with
 * the date and amount prefilled. Variable: "Enter amount", with the date
 * paid and the months it covers. A paid payment shows its expense. A month
 * that isn't one of the bill's due months: "page not found".
 */
export default async function BillPeriodPage({
  params,
}: {
  params: Promise<{ id: string; month: string }>;
}) {
  const { user, house } = await moneyPage();
  const { id, month } = await params;
  const { t, monthsText, periodStatuses } = await billText();
  const locale = await getLocale();
  const details = await withUserTransaction(user, async (tx) => {
    try {
      const found = await getBillPeriod(tx, id, month);
      const form = await expenseFormData(tx, {
        categoryId: found.period.categoryId,
        paidBy: found.period.payerId,
      });
      return { ...found, form };
    } catch (error) {
      if (isFinanceError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!details) notFound();
  const { bill, period, step, form } = details;
  const today = todayIn(house.timeZone);
  const first = period.months[0] ?? period.dueMonth;
  const monthChoices = Array.from({ length: 25 }, (_, index) => addMonths(first, index - 12)).map(
    (value) => ({ value, label: formatMonth(value, locale) }),
  );

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href={`/money/bills/${bill.id}`} variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        <Text variant="title" as="h1" userText>
          {bill.name}
        </Text>
        <Text tone="muted">{t("bills.paymentLabel", { date: formatDay(period.dueOn) })}</Text>
      </div>
      <Card>
        <div className="flex flex-col gap-2">
          <Text variant="subtitle" as="p">
            <bdi dir="ltr">{formatMoney(period.amount)}</bdi>
          </Text>
          <Text tone="muted">{t("bills.covers", { months: monthsText(period.months) })}</Text>
          <div className="flex flex-wrap gap-1">
            {periodStatuses(period).map((status) => (
              <Chip key={status.label} tone={status.tone}>
                {status.label}
              </Chip>
            ))}
          </div>
        </div>
      </Card>
      {period.status === "confirmed" && period.expenseId ? (
        <Button href={`/money/expenses/${period.expenseId}`} variant="secondary">
          {t("bills.seeExpense")}
        </Button>
      ) : period.status === "open" ? (
        <Card as="section">
          <ConfirmForm
            billId={bill.id}
            dueMonth={period.dueMonth}
            isFixed={bill.isFixed}
            amount={period.amount}
            paidOn={bill.isFixed ? period.dueOn : today}
            coversFrom={first}
            coversMonths={period.months.length || step}
            monthChoices={monthChoices}
            back={`/money/bills/${bill.id}`}
          />
        </Card>
      ) : null}
      {period.status === "open" ? (
        <>
          <SkipPeriod billId={bill.id} dueMonth={period.dueMonth} />
          <Card as="section" labelledBy="change-payment">
            <div className="flex flex-col gap-4">
              <Text variant="subtitle" as="h2" id="change-payment">
                {t("bills.justThisTitle")}
              </Text>
              <ChangeBillForm
                billId={bill.id}
                payments={[]}
                defaultPayment={period.dueMonth}
                onlyThis
                values={{
                  amount: period.amount,
                  categoryId: period.categoryId,
                  isMust: period.isMust,
                  payerId: period.payerId,
                  paymentMethod: period.paymentMethod ?? "",
                }}
                categories={form.categories}
                payers={form.payers}
              />
            </div>
          </Card>
        </>
      ) : null}
    </main>
  );
}

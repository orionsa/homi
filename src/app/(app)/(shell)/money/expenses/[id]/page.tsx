import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay, formatMoney } from "@/lib/format";
import { monthOf } from "@/lib/months";
import { getExpense, isFinanceError, type ExpenseDetails } from "@/modules/finance";
import { ArrowLeft, Button, Card, MoneyRow, Text } from "@/ui";

import { moneyPage } from "../../money-server";
import { ExpenseForm } from "../ExpenseForm";
import { expenseFormData } from "../form-data";
import { DeleteExpense } from "./DeleteExpense";

/**
 * One expense (spec 003, AC-1.6, AC-1.7, AC-1.9; contracts/routes.md
 * `/money/expenses/[id]`): every field, editable; where it came from; and
 * "Delete" with "Undo". Another house's expense, a deleted one or an unknown
 * id: "page not found" (AC-9.1).
 */
export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await moneyPage();
  const { id } = await params;
  const t = await getTranslations("money");
  const loaded = await withUserTransaction(user, async (tx) => {
    let expense: ExpenseDetails;
    try {
      expense = await getExpense(tx, id);
    } catch (error) {
      if (isFinanceError(error) && error.code === "not-found") return null;
      throw error;
    }
    const data = await expenseFormData(tx, {
      categoryId: expense.categoryId,
      paidBy: expense.paidBy,
    });
    return { expense, data };
  });
  if (!loaded) notFound();
  const { expense, data } = loaded;
  const back = `/money?month=${monthOf(expense.paidOn)}`;
  const SOURCES = ["manual", "recurring", "shopping", "task"] as const;
  const source = SOURCES.find((each) => each === expense.source) ?? "manual";

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href={back} variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        <Text variant="title" as="h1">
          {t("expense.title")}
        </Text>
        <Text tone="muted">{t(`expense.source.${source}`)}</Text>
        {expense.bill && !expense.bill.deleted ? (
          <div>
            <Button href={`/money/bills/${expense.bill.id}`} variant="ghost" size="sm">
              {t("bills.fromBill", { name: expense.bill.name })}
            </Button>
          </div>
        ) : null}
      </div>
      <Card as="section" labelledBy="expense-cost">
        <div className="flex flex-col gap-3">
          <Text variant="subtitle" as="h2" id="expense-cost">
            {t("refunds.listTitle")}
          </Text>
          <dl className="flex flex-col gap-1">
            {(
              [
                ["refunds.paid", expense.amount],
                ["refunds.refunded", expense.refunded],
                ["refunds.finalCost", expense.finalCost],
              ] as const
            ).map(([label, amount]) => (
              <div key={label} className="flex items-center justify-between gap-3">
                <dt>
                  <Text tone="muted">{t(label)}</Text>
                </dt>
                <dd>
                  <Text weight="medium">
                    <bdi dir="ltr">{formatMoney(amount)}</bdi>
                  </Text>
                </dd>
              </div>
            ))}
          </dl>
          {expense.refunds.length > 0 ? (
            <ul className="flex flex-col">
              {expense.refunds.map((refund) => (
                <li key={refund.id}>
                  <MoneyRow
                    amount={refund.amount}
                    label={
                      refund.description ??
                      t("refunds.rowLabel", { date: formatDay(refund.receivedOn) })
                    }
                    detail={formatDay(refund.receivedOn)}
                    href={`/money/refunds/${refund.id}`}
                  />
                </li>
              ))}
            </ul>
          ) : null}
          {expense.finalCost > 0 ? (
            <div>
              <Button href={`/money/expenses/${expense.id}/refund`} variant="secondary">
                {t("refunds.add")}
              </Button>
            </div>
          ) : null}
        </div>
      </Card>
      <Card as="section">
        <ExpenseForm
          {...data}
          expenseId={expense.id}
          back={back}
          detailsOpen
          fromBill={expense.bill !== null && !expense.bill.deleted}
          values={{
            amount: expense.amount,
            categoryId: expense.categoryId,
            isMust: expense.isMust,
            paidOn: expense.paidOn,
            paidBy: expense.paidBy,
            paymentMethod: expense.paymentMethod ?? "",
            description: expense.description ?? "",
            forWhom: expense.forWhom,
            tags: expense.tags,
            store: expense.store,
          }}
        />
      </Card>
      <DeleteExpense expenseId={expense.id} />
    </main>
  );
}

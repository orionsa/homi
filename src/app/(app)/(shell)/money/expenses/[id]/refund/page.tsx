import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { getExpense, isFinanceError } from "@/modules/finance";
import { MoneyScreen } from "../../../MoneyScreen";

import { moneyPage } from "../../../money-server";
import { RefundForm } from "../../../refunds/RefundForm";

/**
 * Adding a refund to an expense (spec 003, AC-5.1, AC-5.2; contracts/routes.md
 * `/money/expenses/[id]/refund`): shows how much can still be refunded.
 */
export default async function NewRefundPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, house } = await moneyPage();
  const { id } = await params;
  const t = await getTranslations("money");
  const expense = await withUserTransaction(user, async (tx) => {
    try {
      return await getExpense(tx, id);
    } catch (error) {
      if (isFinanceError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!expense) notFound();
  return (
    <MoneyScreen
      title={t("refunds.newTitle")}
      section="month"
      back={`/money/expenses/${expense.id}`}
      form
    >
      <RefundForm
        expenseId={expense.id}
        maxAmount={expense.finalCost}
        receivedOn={todayIn(house.timeZone)}
        description=""
      />
    </MoneyScreen>
  );
}

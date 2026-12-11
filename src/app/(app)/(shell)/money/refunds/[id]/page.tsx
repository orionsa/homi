import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { getRefund, isFinanceError } from "@/modules/finance";
import { Card } from "@/ui";

import { MoneyScreen } from "../../MoneyScreen";

import { moneyPage } from "../../money-server";
import { UndoDelete } from "../../UndoDelete";
import { deleteRefundAction, restoreRefundAction } from "../actions";
import { RefundForm } from "../RefundForm";

/** One refund (spec 003, AC-5.7; contracts/routes.md `/money/refunds/[id]`): change or delete it. */
export default async function RefundPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await moneyPage();
  const { id } = await params;
  const t = await getTranslations("money");
  const refund = await withUserTransaction(user, async (tx) => {
    try {
      return await getRefund(tx, id);
    } catch (error) {
      if (isFinanceError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!refund) notFound();
  const back = `/money/expenses/${refund.expenseId}`;
  return (
    <MoneyScreen title={t("refunds.title")} section="month" back={back} form>
      <Card as="section">
        <RefundForm
          expenseId={refund.expenseId}
          refundId={refund.id}
          maxAmount={refund.maxAmount}
          amount={refund.amount}
          receivedOn={refund.receivedOn}
          description={refund.description ?? ""}
        />
      </Card>
      <UndoDelete
        remove={deleteRefundAction.bind(null, refund.id)}
        restore={restoreRefundAction.bind(null, refund.id)}
        to={back}
        labels={{
          button: t("refunds.delete"),
          deleted: t("refunds.deleted"),
          restored: t("refunds.restored"),
        }}
      />
    </MoneyScreen>
  );
}

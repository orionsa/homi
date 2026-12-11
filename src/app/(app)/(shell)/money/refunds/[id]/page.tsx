import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { getRefund, isFinanceError } from "@/modules/finance";
import { ArrowLeft, Button, Card, Text } from "@/ui";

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
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href={back} variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <Text variant="title" as="h1">
        {t("refunds.title")}
      </Text>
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
    </main>
  );
}

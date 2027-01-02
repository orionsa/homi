import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { getIncomeEntry, isFinanceError } from "@/modules/finance";
import { Card, Text } from "@/ui";

import { MoneyScreen } from "../../../MoneyScreen";

import { moneyPage } from "../../../money-server";
import { UndoDelete } from "../../../UndoDelete";
import { deleteIncomeEntryAction, restoreIncomeEntryAction } from "../../actions";
import { ownerChoices } from "../../income-server";
import { EntryForm } from "./EntryForm";

/**
 * One income entry (spec 003, AC-4.4, AC-4.5; contracts/routes.md
 * `/money/income/entries/[id]`): change it, or delete it with "Undo".
 */
export default async function IncomeEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await moneyPage();
  const { id } = await params;
  const t = await getTranslations("money");
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      const entry = await getIncomeEntry(tx, id);
      return { entry, owners: await ownerChoices(tx, entry.memberId) };
    } catch (error) {
      if (isFinanceError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!loaded) notFound();
  const { entry, owners } = loaded;
  const back = `/money/income?month=${entry.month}`;
  return (
    <MoneyScreen
      title={entry.name ?? t("income.entryTitle")}
      userTitle
      section="income"
      back={back}
      form
    >
      <div className="flex flex-col gap-1">
        <Text tone="muted">
          {entry.source === "recurring"
            ? t("income.sourceRecurring")
            : entry.imported
              ? t("income.sourceImport")
              : t("income.sourceOneOff")}
        </Text>
      </div>
      <Card as="section">
        <EntryForm
          entryId={entry.id}
          recurring={entry.source === "recurring"}
          amount={entry.amount}
          receivedOn={entry.receivedOn}
          owner={entry.memberId ?? "household"}
          description={entry.description ?? ""}
          owners={owners}
        />
      </Card>
      <UndoDelete
        remove={deleteIncomeEntryAction.bind(null, entry.id)}
        restore={restoreIncomeEntryAction.bind(null, entry.id)}
        to={back}
        labels={{
          button: t("income.delete"),
          deleted: t("income.deleted"),
          restored: t("income.restored"),
        }}
      />
    </MoneyScreen>
  );
}

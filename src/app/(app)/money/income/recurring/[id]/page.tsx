import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatMoney, formatMonth } from "@/lib/format";
import { monthOf, todayIn } from "@/lib/months";
import { getRecurringIncome, isFinanceError } from "@/modules/finance";
import { ArrowLeft, Button, Card, Text } from "@/ui";

import { moneyPage } from "../../../money-server";
import { UndoDelete } from "../../../UndoDelete";
import { deleteRecurringIncomeAction, restoreRecurringIncomeAction } from "../../actions";
import { monthChoices, ownerChoices } from "../../income-server";
import { RecurringForm } from "./RecurringForm";

/**
 * One recurring income (spec 003, AC-4.4, AC-4.6; contracts/routes.md
 * `/money/income/recurring/[id]`): change it, stop it, or delete it with
 * "Undo".
 */
export default async function RecurringIncomePage({ params }: { params: Promise<{ id: string }> }) {
  const { user, house } = await moneyPage();
  const { id } = await params;
  const t = await getTranslations("money");
  const locale = await getLocale();
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      const income = await getRecurringIncome(tx, id);
      return { income, owners: await ownerChoices(tx, income.memberId) };
    } catch (error) {
      if (isFinanceError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!loaded) notFound();
  const { income, owners } = loaded;
  const months = await monthChoices(monthOf(todayIn(house.timeZone)));
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href="/money/income" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        <Text variant="title" as="h1" userText>
          {income.name}
        </Text>
        <Text tone="muted">
          <bdi dir="ltr">{formatMoney(income.amount)}</bdi>
          {" · "}
          {income.endsMonth
            ? t("income.until", { month: formatMonth(income.endsMonth, locale) })
            : t("income.since", { month: formatMonth(income.startsMonth, locale) })}
        </Text>
      </div>
      <Card as="section">
        <RecurringForm
          incomeId={income.id}
          name={income.name}
          owner={income.memberId ?? "household"}
          endsMonth={income.endsMonth ?? ""}
          owners={owners}
          months={months.filter((month) => month.value >= income.startsMonth)}
        />
      </Card>
      <UndoDelete
        remove={deleteRecurringIncomeAction.bind(null, income.id)}
        restore={restoreRecurringIncomeAction.bind(null, income.id)}
        to="/money/income"
        labels={{
          button: t("income.delete"),
          deleted: t("income.deleted"),
          restored: t("income.restored"),
        }}
      />
    </main>
  );
}

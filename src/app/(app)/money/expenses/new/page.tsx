import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { safeNext } from "@/lib/safe-next";
import { ArrowLeft, Button, Text } from "@/ui";

import { moneyPage } from "../../money-server";
import { ExpenseForm } from "../ExpenseForm";
import { expenseFormData } from "../form-data";

/**
 * Quick add (spec 003, AC-1.1–1.4, SC-001; contracts/routes.md
 * `/money/expenses/new`): reached from "+ Expense" on the home screen and
 * the money screen; afterwards back where the person came from (`?back=`,
 * same-site paths only).
 */
export default async function NewExpensePage({
  searchParams,
}: {
  searchParams: Promise<{ back?: string | string[] }>;
}) {
  const { user, member, house } = await moneyPage();
  const { back: backParam } = await searchParams;
  const back = safeNext(typeof backParam === "string" ? backParam : undefined, "/money");
  const t = await getTranslations("money");
  const data = await withUserTransaction(user, (tx) => expenseFormData(tx));
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href={back} variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <Text variant="title" as="h1">
        {t("expense.newTitle")}
      </Text>
      <ExpenseForm
        {...data}
        back={back}
        values={{
          categoryId: null,
          isMust: true,
          paidOn: todayIn(house.timeZone),
          paidBy: member.id,
          paymentMethod: "",
          description: "",
          forWhom: [],
          tags: [],
          store: null,
        }}
      />
    </main>
  );
}

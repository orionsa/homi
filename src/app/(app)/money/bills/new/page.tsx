import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { ArrowLeft, Button, Text } from "@/ui";

import { expenseFormData } from "../../expenses/form-data";
import { moneyPage } from "../../money-server";
import { BillForm } from "../BillForm";

/** Setting up a recurring bill (spec 003, AC-3.1; contracts/routes.md `/money/bills/new`). */
export default async function NewBillPage() {
  const { user, member, house } = await moneyPage();
  const t = await getTranslations("money");
  const { categories, payers } = await withUserTransaction(user, (tx) => expenseFormData(tx));
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href="/money/bills" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <Text variant="title" as="h1">
        {t("bills.newTitle")}
      </Text>
      <BillForm
        categories={categories}
        payers={payers}
        payerId={member.id}
        firstDueOn={todayIn(house.timeZone)}
        today={todayIn(house.timeZone)}
      />
    </main>
  );
}

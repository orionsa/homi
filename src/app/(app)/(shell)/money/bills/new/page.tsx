import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { MoneyScreen } from "../../MoneyScreen";

import { expenseFormData } from "../../expenses/form-data";
import { moneyPage } from "../../money-server";
import { BillForm } from "../BillForm";

/** Setting up a recurring bill (spec 003, AC-3.1; contracts/routes.md `/money/bills/new`). */
export default async function NewBillPage() {
  const { user, member, house } = await moneyPage();
  const t = await getTranslations("money");
  const { categories, payers } = await withUserTransaction(user, (tx) => expenseFormData(tx));
  return (
    <MoneyScreen title={t("bills.newTitle")} section="bills" back="/money/bills" form>
      <BillForm
        categories={categories}
        payers={payers}
        payerId={member.id}
        firstDueOn={todayIn(house.timeZone)}
        today={todayIn(house.timeZone)}
      />
    </MoneyScreen>
  );
}

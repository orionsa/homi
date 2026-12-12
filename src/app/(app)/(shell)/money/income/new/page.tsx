import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { monthOf, todayIn } from "@/lib/months";
import { MoneyScreen } from "../../MoneyScreen";

import { moneyPage } from "../../money-server";
import { IncomeForm } from "../IncomeForm";
import { monthChoices, ownerChoices } from "../income-server";

/** New income (spec 003, AC-4.1, AC-4.3; contracts/routes.md `/money/income/new`). */
export default async function NewIncomePage() {
  const { user, member, house } = await moneyPage();
  const t = await getTranslations("money");
  const today = todayIn(house.timeZone);
  const owners = await withUserTransaction(user, (tx) => ownerChoices(tx));
  return (
    <MoneyScreen title={t("income.newTitle")} section="income" back="/money/income" form>
      <IncomeForm
        owners={owners}
        me={member.id}
        today={today}
        thisMonth={monthOf(today)}
        months={await monthChoices(monthOf(today))}
      />
    </MoneyScreen>
  );
}

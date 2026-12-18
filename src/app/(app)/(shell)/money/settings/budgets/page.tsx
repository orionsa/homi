import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { requireReleased } from "@/lib/release";
import { listBudgets } from "@/modules/finance";
import { Text } from "@/ui";

import { MoneyScreen } from "../../MoneyScreen";

import { categoryNamer, moneyPage } from "../../money-server";
import { BudgetsList, type BudgetItem } from "./BudgetsList";

/**
 * Budgets (spec 009, AC-1.1–1.5; contracts/routes.md
 * `/money/settings/budgets`): every category that isn't hidden, in the
 * house's order, with this month's budget or "No budget"; then "Hidden
 * categories with a budget" when there are any. Tapping a category opens a
 * sheet to set, change or remove its budget. Behind the `finance` and
 * `dashboard` switches.
 */
export default async function BudgetsPage() {
  const { user } = await moneyPage();
  await requireReleased("dashboard");
  const t = await getTranslations("money.budgets");
  const nameOf = await categoryNamer();
  const settings = await withUserTransaction(user, (tx) => listBudgets(tx));
  const items: BudgetItem[] = settings.map((setting) => ({
    categoryId: setting.id,
    name: nameOf(setting),
    emoji: setting.emoji,
    amount: setting.amount,
  }));
  const shown = items.filter((_, index) => !settings[index]!.hidden);
  const hidden = items.filter((_, index) => settings[index]!.hidden);
  return (
    <MoneyScreen title={t("title")} section="settings" back="/money/settings">
      <Text tone="muted">{t("appliesFromNow")}</Text>
      <BudgetsList shown={shown} hidden={hidden} />
    </MoneyScreen>
  );
}

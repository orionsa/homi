import { getTranslations } from "next-intl/server";

import { Banknote, Button, EmptyState } from "@/ui";

/** AC-3.7: a month with no income and no spending offers adding an expense. */
export async function EmptyMonth() {
  const t = await getTranslations("money.dashboard");
  return (
    <EmptyState
      icon={Banknote}
      title={t("empty")}
      action={
        <Button href="/money/expenses/new" size="sm">
          {t("addExpense")}
        </Button>
      }
    />
  );
}

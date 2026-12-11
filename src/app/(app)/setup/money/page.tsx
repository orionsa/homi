import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn } from "@/lib/months";
import { listCategories } from "@/modules/finance";
import { listMembers } from "@/modules/identity";
import { Button, Steps, Text } from "@/ui";

import { moneyPage } from "../../(shell)/money/money-server";
import { stepCount } from "../next-step";
import { MoneyBasicsForm } from "./MoneyBasicsForm";

/**
 * "Money basics" (spec 003, AC-8.1–8.3; contracts/routes.md `/setup/money`):
 * after the members step, a monthly contribution per active adult and admin,
 * and the common bills with their suggested settings; Save or Skip. Admins
 * only; "page not found" while money isn't released.
 */
export default async function MoneyBasicsPage() {
  const { user, member, house } = await moneyPage();
  if (member.role !== "admin") notFound();
  const t = await getTranslations("setup");
  const { adults, categories } = await withUserTransaction(user, async (tx) => ({
    adults: (await listMembers(tx)).filter((each) => each.hasLogin && each.role !== "kid"),
    categories: await listCategories(tx, { includeHidden: true }),
  }));
  const idOf = (key: string) => categories.find((category) => category.defaultKey === key)?.id;
  const housing = idOf("housing") ?? categories[0]?.id ?? "";
  const bills = idOf("bills") ?? categories[0]?.id ?? "";
  const total = stepCount(true);
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <Steps current={total} total={total} label={t("steps", { current: total, total })} />
      <div className="flex flex-col gap-1">
        <Text variant="title" as="h1">
          {t("money.title")}
        </Text>
        <Text tone="muted">{t("money.intro")}</Text>
      </div>
      <MoneyBasicsForm
        adults={adults.map((adult) => ({ id: adult.id, name: adult.displayName }))}
        categoryIds={{ housing, bills }}
        firstDueOn={`${addMonths(monthOf(todayIn(house.timeZone)), 1)}-10`}
      />
      <Button href="/" variant="ghost" fullWidth>
        {t("skip")}
      </Button>
    </main>
  );
}

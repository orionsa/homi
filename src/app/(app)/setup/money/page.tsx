import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { monthOf, todayIn } from "@/lib/months";
import { listCategories } from "@/modules/finance";
import { getSetupChecklist, listMembers } from "@/modules/identity";
import { Button, CenteredCard, Steps, Text } from "@/ui";

import { moneyPage } from "../../(shell)/money/money-server";
import { afterMoneyStep, stepCount, visibleSteps } from "../next-step";
import { setupReleases } from "../releases";
import { MoneyBasicsForm } from "./MoneyBasicsForm";

/**
 * "Money basics" (spec 003, AC-8.1–8.3; contracts/routes.md `/setup/money`):
 * after the members step, a monthly contribution per active adult and admin,
 * and the common bills with their suggested settings; Save or Skip. Admins
 * only; "page not found" while money isn't released. Then "Shopping" while
 * it's released and unfinished (spec 005, R9), otherwise home.
 */
export default async function MoneyBasicsPage() {
  const { user, member, house } = await moneyPage();
  if (member.role !== "admin") notFound();
  const t = await getTranslations("setup");
  const { adults, categories, steps } = await withUserTransaction(user, async (tx) => ({
    adults: (await listMembers(tx)).filter((each) => each.hasLogin && each.role !== "kid"),
    categories: await listCategories(tx, { includeHidden: true }),
    steps: await getSetupChecklist(tx),
  }));
  const idOf = (key: string) => categories.find((category) => category.defaultKey === key)?.id;
  const housing = idOf("housing") ?? categories[0]?.id ?? "";
  const bills = idOf("bills") ?? categories[0]?.id ?? "";
  const released = await setupReleases();
  const total = stepCount(released);
  // New house, "you", members, then this one.
  const current = 4;
  const next = afterMoneyStep(visibleSteps(steps, released));
  return (
    <CenteredCard>
      <Steps current={current} total={total} label={t("steps", { current, total })} />
      <div className="flex flex-col gap-1">
        <Text variant="title" as="h1">
          {t("money.title")}
        </Text>
        <Text tone="muted">{t("money.intro")}</Text>
      </div>
      <MoneyBasicsForm
        adults={adults.map((adult) => ({ id: adult.id, name: adult.displayName }))}
        categoryIds={{ housing, bills }}
        firstDueOn={`${monthOf(todayIn(house.timeZone))}-10`}
        next={next}
      />
      <Button href={next} variant="ghost" fullWidth>
        {t("skip")}
      </Button>
    </CenteredCard>
  );
}

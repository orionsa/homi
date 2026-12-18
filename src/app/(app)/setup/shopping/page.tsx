import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { getSetupChecklist } from "@/modules/identity";
import { GROUP_KEYS, SUGGESTED_ITEMS } from "@/modules/shopping";
import { Button, CenteredCard, Steps, Text } from "@/ui";

import { shoppingPage } from "../../(shell)/shopping/shopping-server";
import { afterShoppingStep, stepCount, visibleSteps } from "../next-step";
import { setupReleases } from "../releases";
import { ShoppingSetupForm } from "./ShoppingSetupForm";

/**
 * "Shopping", the last guided step (spec 005, AC-7.1–7.3; research R9;
 * contracts/routes.md `/setup/shopping`): the suggested items by group, none
 * ticked, in the admin's language; they tick items, add their own and change
 * an item's group or quantity. Save or Skip; both go on to "Install and
 * notifications" while it's released and unfinished (spec 008, AC-1.1),
 * otherwise home. Admins only; "page not found" while shopping isn't released.
 */
export default async function ShoppingSetupPage() {
  const { user, member } = await shoppingPage();
  if (member.role !== "admin") notFound();
  const t = await getTranslations("setup");
  const groups = await getTranslations("shoppingGroups");
  const released = await setupReleases();
  const total = stepCount(released);
  // New house, "you", members, Money basics, then this one.
  const current = 5;
  const next = afterShoppingStep(
    visibleSteps(await withUserTransaction(user, getSetupChecklist), released),
  );
  return (
    <CenteredCard>
      <Steps current={current} total={total} label={t("steps", { current, total })} />
      <div className="flex flex-col gap-1">
        <Text variant="title" as="h1">
          {t("shopping.title")}
        </Text>
        <Text tone="muted">{t("shopping.intro")}</Text>
      </div>
      <ShoppingSetupForm
        suggested={SUGGESTED_ITEMS.map((item) => ({
          key: item.key,
          name: t(`shopping.items.${item.key}`),
          group: item.group,
          isNotMust: "isNotMust" in item && item.isNotMust,
        }))}
        groups={GROUP_KEYS.map((key) => ({ key, name: groups(key) }))}
        next={next}
      />
      <Button href={next} variant="ghost" fullWidth>
        {t("skip")}
      </Button>
    </CenteredCard>
  );
}

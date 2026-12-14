import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { GROUP_KEYS, SUGGESTED_ITEMS } from "@/modules/shopping";
import { Button, CenteredCard, Steps, Text } from "@/ui";

import { shoppingPage } from "../../(shell)/shopping/shopping-server";
import { stepCount } from "../next-step";
import { ShoppingSetupForm } from "./ShoppingSetupForm";

/**
 * "Shopping", the last guided step (spec 005, AC-7.1–7.3; research R9;
 * contracts/routes.md `/setup/shopping`): the suggested items by group, none
 * ticked, in the admin's language; they tick items, add their own and change
 * an item's group or quantity. Save or Skip; both go home. Admins only;
 * "page not found" while shopping isn't released.
 */
export default async function ShoppingSetupPage() {
  const { member } = await shoppingPage();
  if (member.role !== "admin") notFound();
  const t = await getTranslations("setup");
  const groups = await getTranslations("shoppingGroups");
  const total = stepCount({ finance: true, shopping: true });
  return (
    <CenteredCard>
      <Steps current={total} total={total} label={t("steps", { current: total, total })} />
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
      />
      <Button href="/" variant="ghost" fullWidth>
        {t("skip")}
      </Button>
    </CenteredCard>
  );
}

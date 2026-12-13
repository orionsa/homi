import { getTranslations } from "next-intl/server";

import { PageBody, Text, TopBar } from "@/ui";

import { LiveRefresh } from "../../../LiveRefresh";
import { shoppingPage } from "../../../shopping-server";
import { loadList } from "../load";
import { ShopView } from "./ShopView";

/**
 * Shopping mode (spec 005, AC-2.1–2.3; contracts/routes.md
 * `/shopping/lists/[id]/shop`): the items to buy with large checkboxes, by
 * group in the fixed order, "not-must" marked; what's checked moves to "In
 * the cart" below. The add field stays, and other phones' changes show live.
 * "Finish shopping" comes in T013.
 */
export default async function ShopPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, house } = await shoppingPage();
  const { id } = await params;
  const t = await getTranslations("shopping");
  const list = await loadList(user, house.timeZone, id);

  return (
    <>
      <TopBar
        title={list.title}
        back={{ href: `/shopping/lists/${list.list.id}`, label: t("shop.back") }}
        userText={list.userText}
      />
      <PageBody>
        <LiveRefresh houseId={house.id} listId={list.list.id} />
        <Text tone="muted">{t("shop.intro")}</Text>
        <ShopView
          listId={list.list.id}
          tripId={list.tripId}
          groups={list.groups}
          groupOptions={list.groupOptions}
        />
      </PageBody>
    </>
  );
}

import { getTranslations } from "next-intl/server";

import { Button, PageBody, Text, TopBar } from "@/ui";

import { LiveRefresh } from "../../../LiveRefresh";
import { shoppingPage } from "../../../shopping-server";
import { hasChecked, loadList, notGoingText } from "../load";
import { ListEnded } from "../ListEnded";
import { TypedTextKeeper } from "../TypedText";
import { ShopView } from "./ShopView";

/**
 * Shopping mode (spec 005, AC-2.1–2.3; contracts/routes.md
 * `/shopping/lists/[id]/shop`): the items to buy with large checkboxes, by
 * group in the fixed order, "not-must" marked; what's checked moves to "In
 * the cart" below. The add field stays, and other phones' changes show live.
 * "Finish shopping" shows below once something is in the cart (T013), to
 * the adult going shopping only (AC-2.4); anyone else is told who can finish.
 */
export default async function ShopPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, member, house } = await shoppingPage();
  const { id } = await params;
  const t = await getTranslations("shopping");
  const loaded = await loadList(user, { memberId: member.id, timeZone: house.timeZone }, id);
  // The keeper is around both screens, so typed text outlives the add field (spec 014, AC-3.6).
  if ("ended" in loaded) {
    return (
      <TypedTextKeeper key={id}>
        <ListEnded ended={loaded.ended} />
      </TypedTextKeeper>
    );
  }
  const list = loaded;

  return (
    <TypedTextKeeper key={id}>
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
          going={list.going}
        />
        {!hasChecked(list) ? null : list.shopper?.id === member.id ? (
          <div>
            <Button href={`/shopping/lists/${list.list.id}/finish`}>{t("finish.open")}</Button>
          </div>
        ) : (
          <Text tone="muted">{notGoingText(t, list.shopper)}</Text>
        )}
      </PageBody>
    </TypedTextKeeper>
  );
}

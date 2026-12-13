import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { safeNext } from "@/lib/safe-next";
import { listLists } from "@/modules/shopping";
import { EmptyState, FormWidth, ListChecks, PageBody, TopBar } from "@/ui";

import { listName } from "../list-name";
import { shoppingPage } from "../shopping-server";
import { QuickAddItem } from "./QuickAddItem";

/**
 * Quick add of a shopping item (spec 005, AC-1.9; contracts/routes.md
 * `/shopping/add?list=&back=`): "+" → "Shopping item". The add field for the
 * Supermarket list, or the list given, with a list picker and the same
 * suggestions; afterwards back where the person came from (`?back=`,
 * same-site paths only).
 */
export default async function QuickAddShoppingItemPage({
  searchParams,
}: {
  searchParams: Promise<{ list?: string | string[]; back?: string | string[] }>;
}) {
  const { user, house } = await shoppingPage();
  const { list: listParam, back: backParam } = await searchParams;
  const back = safeNext(typeof backParam === "string" ? backParam : undefined, "/shopping");
  const t = await getTranslations("shopping");
  const navigation = await getTranslations("navigation");
  const words = {
    supermarket: t("supermarketList"),
    quickList: (date: string) => t("quickListName", { date }),
  };
  const lists = (await withUserTransaction(user, (tx) => listLists(tx)))
    .filter((list) => list.currentTripId !== null)
    .map((list) => ({
      id: list.id,
      tripId: list.currentTripId!,
      name: listName(list, words, house.timeZone),
      isMain: list.isMain,
    }));
  const chosen =
    lists.find((list) => list.id === listParam) ?? lists.find((list) => list.isMain) ?? lists[0];

  return (
    <>
      <TopBar title={navigation("addShoppingItem")} back={{ href: back, label: t("back") }} />
      <PageBody>
        <FormWidth>
          {chosen ? (
            <QuickAddItem
              lists={lists.map(({ id, tripId, name }) => ({ id, tripId, name }))}
              initialListId={chosen.id}
              back={back}
            />
          ) : (
            // Every house has its Supermarket list; this is only a safety net.
            <EmptyState icon={ListChecks} title={t("quickAdd.noLists")} />
          )}
        </FormWidth>
      </PageBody>
    </>
  );
}

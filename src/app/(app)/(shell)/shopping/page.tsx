import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listLists } from "@/modules/shopping";
import { PageBody, TopBar } from "@/ui";

import { ListCard } from "./ListCard";
import { LiveRefresh } from "./LiveRefresh";
import { listName } from "./list-name";
import { shoppingPage } from "./shopping-server";

/**
 * Shopping (spec 005, AC-1.1; contracts/routes.md `/shopping`): the house's
 * lists, the Supermarket list first, each with its number of items.
 */
export default async function ShoppingPage() {
  const { user, house } = await shoppingPage();
  const t = await getTranslations("shopping");
  const lists = await withUserTransaction(user, (tx) => listLists(tx));
  const words = {
    supermarket: t("supermarketList"),
    quickList: (date: string) => t("quickListName", { date }),
  };
  return (
    <>
      <TopBar title={t("title")} />
      <PageBody>
        <LiveRefresh houseId={house.id} />
        <ul className="flex flex-col gap-3" aria-label={t("listsLabel")}>
          {lists.map((list) => (
            <li key={list.id}>
              <ListCard
                href={`/shopping/lists/${list.id}`}
                name={listName(list, words, house.timeZone)}
                userName={!list.isMain && list.name !== null}
                count={t("itemCount", { count: list.itemCount })}
              />
            </li>
          ))}
        </ul>
      </PageBody>
    </>
  );
}

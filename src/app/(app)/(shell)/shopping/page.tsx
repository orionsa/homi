import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listLists } from "@/modules/shopping";
import { isolate } from "@/lib/format";
import { Button, firstWord, PageBody, Plus, Settings, TopBar } from "@/ui";

import { ListCard } from "./ListCard";
import { LiveRefresh } from "./LiveRefresh";
import { isTyped, listName } from "./list-name";
import { shoppingPage } from "./shopping-server";

/**
 * Shopping (spec 005, AC-1.1; contracts/routes.md `/shopping`): the house's
 * lists, the Supermarket list first, then the other recurring lists and the
 * open quick lists (AC-4.1), each with its number of items. "+ Quick list",
 * History (AC-5.4) and Shopping settings.
 */
export default async function ShoppingPage() {
  const { user, member, house } = await shoppingPage();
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
                userName={isTyped(list)}
                count={t("itemCount", { count: list.itemCount })}
                going={
                  list.shopper
                    ? list.shopper.id === member.id
                      ? t("going.me")
                      : t("going.other", { name: isolate(firstWord(list.shopper.name)) })
                    : undefined
                }
              />
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button href="/shopping/quick/new" variant="secondary" icon={Plus}>
            {t("quickNew.open")}
          </Button>
          <Button href="/shopping/history" variant="ghost">
            {t("history.open")}
          </Button>
          <Button href="/shopping/settings" variant="ghost" icon={Settings}>
            {t("settings.open")}
          </Button>
        </div>
      </PageBody>
    </>
  );
}

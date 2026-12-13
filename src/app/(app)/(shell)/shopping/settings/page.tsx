import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay } from "@/lib/format";
import { todayIn } from "@/lib/months";
import { listDeleted, listLists } from "@/modules/shopping";
import { Button, Card, PageBody, Plus, Text, TopBar, UserText } from "@/ui";

import { LiveRefresh } from "../LiveRefresh";
import { isTyped, listName } from "../list-name";
import { shoppingPage } from "../shopping-server";
import { ListOrderButtons } from "./ListOrderButtons";
import { RestoreListButton } from "./RestoreListButton";

/**
 * Shopping settings (spec 005, AC-3.4–3.6, AC-4.4; contracts/routes.md
 * `/shopping/settings`): the recurring lists in their order, Supermarket
 * first and the others with up and down; "Add list"; and "Deleted", with
 * "Restore".
 */
export default async function ShoppingSettingsPage() {
  const { user, house } = await shoppingPage();
  const t = await getTranslations("shopping");
  const { lists, deleted } = await withUserTransaction(user, async (tx) => ({
    lists: (await listLists(tx)).filter((list) => list.kind === "recurring"),
    deleted: await listDeleted(tx),
  }));
  const words = {
    supermarket: t("supermarketList"),
    quickList: (date: string) => t("quickListName", { date }),
  };
  const movable = lists.filter((list) => !list.isMain);

  return (
    <>
      <TopBar title={t("settings.title")} back={{ href: "/shopping", label: t("settings.back") }} />
      <PageBody>
        <LiveRefresh houseId={house.id} />
        <Card as="section" labelledBy="shopping-lists">
          <div className="flex flex-col gap-3">
            <Text variant="subtitle" as="h2" id="shopping-lists">
              {t("settings.listsTitle")}
            </Text>
            <Text tone="muted" variant="caption">
              {t("settings.listsText")}
            </Text>
            <ol className="flex flex-col gap-1" aria-labelledby="shopping-lists">
              {lists.map((list) => {
                const name = listName(list, words, house.timeZone);
                const place = movable.findIndex((each) => each.id === list.id);
                return (
                  <li key={list.id} className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <Button href={`/shopping/lists/${list.id}/settings`} variant="ghost" wrap>
                        {isTyped(list) ? <UserText>{name}</UserText> : name}
                      </Button>
                    </div>
                    {list.isMain ? null : (
                      <ListOrderButtons
                        listId={list.id}
                        name={name}
                        first={place === 0}
                        last={place === movable.length - 1}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
            <div>
              <Button href="/shopping/lists/new" variant="secondary" icon={Plus}>
                {t("settings.addList")}
              </Button>
            </div>
          </div>
        </Card>

        <Card as="section" labelledBy="shopping-deleted">
          <div className="flex flex-col gap-3">
            <Text variant="subtitle" as="h2" id="shopping-deleted">
              {t("settings.deletedTitle")}
            </Text>
            {deleted.length === 0 ? (
              <Text tone="muted">{t("settings.deletedEmpty")}</Text>
            ) : (
              <ul className="flex flex-col gap-2" aria-labelledby="shopping-deleted">
                {deleted.map((list) => {
                  const name = listName({ ...list, isMain: false }, words, house.timeZone);
                  return (
                    <li key={list.id} className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-col">
                        <Text truncate userText={isTyped(list)}>
                          {name}
                        </Text>
                        <Text variant="caption" tone="muted">
                          {t("settings.deletedOn", {
                            date: formatDay(todayIn(house.timeZone, list.deletedAt)),
                          })}
                        </Text>
                      </div>
                      <RestoreListButton listId={list.id} name={name} />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>
      </PageBody>
    </>
  );
}

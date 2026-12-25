import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay } from "@/lib/format";
import { todayIn } from "@/lib/months";
import { listCategories, listStores } from "@/modules/finance";
import { listLists } from "@/modules/shopping";
import { Button, EmptyState, FormWidth, ListChecks, PageBody, TopBar } from "@/ui";

import { categoryNamer } from "../../../../money/money-server";
import { LiveRefresh } from "../../../LiveRefresh";
import { listName } from "../../../list-name";
import { shoppingPage } from "../../../shopping-server";
import { loadList, notGoingText } from "../load";
import { ListEnded } from "../ListEnded";
import { FinishForm } from "./FinishForm";

/**
 * Finishing a trip (spec 005, AC-2.4–2.7, AC-2.9; contracts/routes.md
 * `/shopping/lists/[id]/finish`): the store, the must and not-must amounts,
 * the list's category (a choice when it has none), "paid by you" and today;
 * then the unchecked items to carry over, all ticked. With nothing checked
 * there's nothing to finish yet. A quick list (AC-4.3) chooses its category,
 * starting on Supermarket, and the recurring list its unchecked items go to.
 * Only the adult going shopping finishes (AC-2.4): anyone else is told who
 * can, or to tap "I'm going shopping" first.
 */
export default async function FinishPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, member, house } = await shoppingPage();
  const { id } = await params;
  const t = await getTranslations("shopping");
  const loaded = await loadList(user, { memberId: member.id, timeZone: house.timeZone }, id);
  if ("ended" in loaded) return <ListEnded ended={loaded.ended} />;
  const list = loaded;
  const listHref = `/shopping/lists/${list.list.id}`;
  const isQuick = list.list.kind === "quick";
  const { stores, categories, lists } = await withUserTransaction(user, async (tx) => ({
    stores: await listStores(tx),
    // Hidden ones too: a hidden category still works for the lists that use it
    // (spec edge cases); only visible ones are offered as a choice.
    categories: await listCategories(tx, { includeHidden: true }),
    // Where a quick list's unchecked items can go: recurring lists, Supermarket first.
    lists: isQuick ? await listLists(tx) : [],
  }));
  const nameOf = await categoryNamer();

  const items = list.groups.flatMap((group) => group.items);
  const unchecked = items.filter((item) => !item.checked);
  const category = categories.find((each) => each.id === list.list.categoryId);
  const words = {
    supermarket: t("supermarketList"),
    quickList: (date: string) => t("quickListName", { date }),
  };
  const supermarket = categories.find((each) => each.defaultKey === "supermarket" && !each.hidden);
  const shopHref = `/shopping/lists/${list.list.id}/shop`;

  return (
    <>
      <TopBar
        title={t("finish.title")}
        back={{ href: `/shopping/lists/${list.list.id}`, label: t("shop.back") }}
      />
      <PageBody>
        {/* An item added meanwhile is offered for carrying over too (FR-010). */}
        <LiveRefresh houseId={house.id} listId={list.list.id} />
        <FormWidth>
          <FinishForm
            listId={list.list.id}
            tripId={list.tripId}
            listTitle={list.title}
            stores={stores.map(({ id: storeId, name }) => ({ id: storeId, name }))}
            category={category ? { id: category.id, name: nameOf(category) } : null}
            categoryOptions={categories
              .filter((each) => !each.hidden)
              .map((each) => ({ value: each.id, label: nameOf(each) }))}
            today={formatDay(todayIn(house.timeZone))}
            unchecked={unchecked.map((item) => ({ id: item.id, name: item.name }))}
            canFinish={items.some((item) => item.checked)}
            notGoing={
              // Only the adult going shopping finishes (AC-2.4). The form decides
              // when to show this, so a trip finished meanwhile still says so (AC-2.9).
              list.shopper?.id === member.id ? null : (
                <EmptyState
                  icon={ListChecks}
                  title={notGoingText(t, list.shopper)}
                  action={
                    <Button href={listHref} variant="secondary">
                      {t("finish.backToList")}
                    </Button>
                  }
                />
              )
            }
            quick={
              isQuick
                ? {
                    categoryId: supermarket?.id ?? "",
                    lists: lists
                      .filter((each) => each.kind === "recurring")
                      .map((each) => ({
                        id: each.id,
                        name: listName(each, words, house.timeZone),
                      })),
                  }
                : undefined
            }
            nothingChecked={
              <EmptyState
                icon={ListChecks}
                title={t("finish.nothingChecked")}
                action={
                  <Button href={shopHref} variant="secondary">
                    {t("shop.open")}
                  </Button>
                }
              />
            }
          />
        </FormWidth>
      </PageBody>
    </>
  );
}

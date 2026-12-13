import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay } from "@/lib/format";
import { todayIn } from "@/lib/months";
import { listCategories, listStores } from "@/modules/finance";
import { Button, EmptyState, FormWidth, ListChecks, PageBody, TopBar } from "@/ui";

import { categoryNamer } from "../../../../money/money-server";
import { shoppingPage } from "../../../shopping-server";
import { loadList } from "../load";
import { FinishForm } from "./FinishForm";

/**
 * Finishing a trip (spec 005, AC-2.4–2.7, AC-2.9; contracts/routes.md
 * `/shopping/lists/[id]/finish`): the store, the must and not-must amounts,
 * the list's category (a choice when it has none), "paid by you" and today;
 * then the unchecked items to carry over, all ticked. With nothing checked
 * there's nothing to finish yet.
 */
export default async function FinishPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, house } = await shoppingPage();
  const { id } = await params;
  const t = await getTranslations("shopping");
  const list = await loadList(user, house.timeZone, id);
  const { stores, categories } = await withUserTransaction(user, async (tx) => ({
    stores: await listStores(tx),
    categories: await listCategories(tx),
  }));
  const nameOf = await categoryNamer();

  const items = list.groups.flatMap((group) => group.items);
  const unchecked = items.filter((item) => !item.checked);
  const category = categories.find((each) => each.id === list.list.categoryId);
  const shopHref = `/shopping/lists/${list.list.id}/shop`;

  return (
    <>
      <TopBar
        title={t("finish.title")}
        back={{ href: `/shopping/lists/${list.list.id}`, label: t("shop.back") }}
      />
      <PageBody>
        <FormWidth>
          {items.some((item) => item.checked) ? (
            <FinishForm
              listId={list.list.id}
              tripId={list.tripId}
              listTitle={list.title}
              stores={stores.map(({ id: storeId, name }) => ({ id: storeId, name }))}
              category={category ? { id: category.id, name: nameOf(category) } : null}
              categoryOptions={categories.map((each) => ({ value: each.id, label: nameOf(each) }))}
              today={formatDay(todayIn(house.timeZone))}
              unchecked={unchecked.map((item) => ({ id: item.id, name: item.name }))}
            />
          ) : (
            <EmptyState
              icon={ListChecks}
              title={t("finish.nothingChecked")}
              action={
                <Button href={shopHref} variant="secondary">
                  {t("shop.open")}
                </Button>
              }
            />
          )}
        </FormWidth>
      </PageBody>
    </>
  );
}

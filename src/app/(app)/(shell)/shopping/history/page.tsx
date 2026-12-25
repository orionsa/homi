import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { withUserTransaction } from "@/lib/db/transaction";
import { historyLists, listTrips } from "@/modules/shopping";
import {
  Button,
  EmptyState,
  ListChecks,
  ListSection,
  MoneyRow,
  PageBody,
  RowList,
  TopBar,
} from "@/ui";

import { listName } from "../list-name";
import { shoppingPage } from "../shopping-server";
import { tripWords } from "../trip-shown";
import { HistoryFilter } from "./HistoryFilter";

const idParam = z.string().uuid();

/**
 * Shopping's history (spec 005, AC-5.1, AC-5.4; contracts/routes.md
 * `/shopping/history?list=`): finished trips of every list, quick lists
 * included, newest first, or of the list chosen. Each shows its list, date,
 * store, who finished it, the must and not-must amounts and the total, as
 * they are in money now (research R5). A page at a time: "Older trips".
 * The filter offers every list with trips to show, quick lists included,
 * and choosing one shows its trips straight away.
 */
export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ list?: string | string[]; after?: string | string[] }>;
}) {
  const { user, house } = await shoppingPage();
  const params = await searchParams;
  const t = await getTranslations("shopping");
  const h = await getTranslations("shopping.history");
  // An address someone changed by hand shows everything rather than failing.
  const listId = idParam.safeParse(params.list).data;
  const after = idParam.safeParse(params.after).data;
  const { lists, page } = await withUserTransaction(user, async (tx) => ({
    lists: await historyLists(tx),
    page: await listTrips(tx, { listId, after }),
  }));
  const words = await tripWords(house.timeZone);
  const names = {
    supermarket: t("supermarketList"),
    quickList: (date: string) => t("quickListName", { date }),
  };
  const options = [
    { value: "", label: h("allLists") },
    ...lists.map((list) => ({ value: list.id, label: listName(list, names, house.timeZone) })),
  ];
  // A list not offered (a deleted list) still shows as chosen.
  const shownTrip = page.trips[0];
  if (listId && !options.some((option) => option.value === listId)) {
    options.push({
      value: listId,
      label: shownTrip ? words.listTitle(shownTrip) : h("thisList"),
    });
  }
  const last = page.trips.at(-1);
  const olderHref = last
    ? `/shopping/history?${new URLSearchParams({ ...(listId ? { list: listId } : {}), after: last.id })}`
    : null;

  return (
    <>
      <TopBar title={h("title")} back={{ href: "/shopping", label: t("back") }} />
      <PageBody>
        <HistoryFilter
          // A new choice (back and forward included) starts from the address's list.
          key={listId ?? ""}
          label={h("filter")}
          hint={h("filterHint")}
          options={options}
          value={listId ?? ""}
        />
        {page.trips.length === 0 ? (
          <EmptyState icon={ListChecks} title={after ? h("noOlder") : h("empty")} />
        ) : (
          <ListSection>
            <RowList lines="tight" label={h("tripsLabel")}>
              {page.trips.map((trip) => (
                <li key={trip.id}>
                  <MoneyRow
                    href={`/shopping/trips/${trip.id}`}
                    amount={trip.total}
                    label={words.listTitle(trip)}
                    detail={h("detail", {
                      date: words.day(trip),
                      store: words.store(trip),
                      who: words.who(trip),
                    })}
                    person={words.person(trip)}
                    statuses={words.statuses(trip)}
                  />
                </li>
              ))}
            </RowList>
          </ListSection>
        )}
        {page.hasMore && olderHref ? (
          <div>
            <Button href={olderHref} variant="secondary">
              {h("older")}
            </Button>
          </div>
        ) : null}
      </PageBody>
    </>
  );
}

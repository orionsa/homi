import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { photoUrl } from "@/lib/photos/paths";
import { listMembers } from "@/modules/identity";
import { GROUP_KEYS, getCurrentTrip, isShoppingError, type CurrentTrip } from "@/modules/shopping";
import { memberLabels, PageBody, TopBar, type MemberColor } from "@/ui";

import { listName } from "../../list-name";
import { shoppingPage } from "../../shopping-server";
import { LiveRefresh } from "../../LiveRefresh";
import { ListView } from "./ListView";
import type { ShownGroup } from "./shown";

/**
 * A list (spec 005, AC-1.1–1.5, AC-1.8, AC-3.3; contracts/routes.md
 * `/shopping/lists/[id]`): its current items grouped in the fixed order,
 * with the number of items; the add field; each item opens a sheet.
 * Shopping mode, "I'm going shopping" and "Finish shopping" come in later
 * tasks (T012, T018, T013).
 */
export default async function ListPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  // `?existing=<item id>`: quick add found the name already here (AC-1.8).
  searchParams: Promise<{ existing?: string | string[] }>;
}) {
  const { user, house } = await shoppingPage();
  const { id } = await params;
  const { existing } = await searchParams;
  const t = await getTranslations("shopping");
  const groupName = await getTranslations("shoppingGroups");

  let loaded: { trip: CurrentTrip; members: Awaited<ReturnType<typeof listMembers>> };
  try {
    loaded = await withUserTransaction(user, async (tx) => ({
      trip: await getCurrentTrip(tx, id),
      members: await listMembers(tx),
    }));
  } catch (error) {
    if (isShoppingError(error) && error.code === "not-found") notFound();
    throw error;
  }
  const { trip, members } = loaded;
  // First names, or full names when two current members share one (spec 006, AC-4.1).
  const labels = memberLabels(members);

  const groups: ShownGroup[] = trip.groups.map(({ group, items }) => ({
    group,
    name: groupName(group),
    items: items.map((item) => ({
      id: item.id,
      name: item.name,
      group: item.group,
      quantity: item.quantity,
      note: item.note,
      isNotMust: item.isNotMust,
      carriedOver: item.carriedOver,
      addedBy:
        item.createdBy && item.addedByLabel
          ? {
              name: item.addedByLabel.name,
              color: item.addedByLabel.color as MemberColor,
              photoUrl: photoUrl(item.addedByLabel.photoPath),
              label: t("item.addedBy", {
                name: labels.get(item.createdBy) ?? item.addedByLabel.name,
              }),
            }
          : undefined,
    })),
  }));

  const title = listName(
    trip.list,
    {
      supermarket: t("supermarketList"),
      quickList: (date) => t("quickListName", { date }),
    },
    house.timeZone,
  );
  return (
    <>
      <TopBar
        title={title}
        back={{ href: "/shopping", label: t("back") }}
        userText={!trip.list.isMain && trip.list.name !== null}
      />
      <PageBody>
        <LiveRefresh houseId={house.id} listId={trip.list.id} />
        <ListView
          listId={trip.list.id}
          tripId={trip.trip.id}
          count={t("itemCount", { count: trip.itemCount })}
          groups={groups}
          groupOptions={GROUP_KEYS.map((key) => ({ value: key, label: groupName(key) }))}
          existingId={typeof existing === "string" ? existing : undefined}
        />
      </PageBody>
    </>
  );
}

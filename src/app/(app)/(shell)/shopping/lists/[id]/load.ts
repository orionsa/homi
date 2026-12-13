import "server-only";

import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { photoUrl } from "@/lib/photos/paths";
import { listMembers } from "@/modules/identity";
import { GROUP_KEYS, getCurrentTrip, isShoppingError, type CurrentTrip } from "@/modules/shopping";
import { memberLabels, type MemberColor, type SelectOption } from "@/ui";

import { listName } from "../../list-name";
import type { ShownGroup } from "./shown";

export type LoadedList = {
  list: CurrentTrip["list"];
  tripId: string;
  /** The list's name as shown ("Supermarket", a quick list's date …). */
  title: string;
  /** The name was typed by someone (keeps its own direction). */
  userText: boolean;
  count: string;
  groups: ShownGroup[];
  groupOptions: SelectOption[];
};

/**
 * A list's current items for the list page and shopping mode (spec 005,
 * T008, T012): grouped in AC-3.3's order, with who added each, whether it's
 * checked, and the words the screens need. Another house's list, or one
 * that isn't there, is "page not found".
 */
export async function loadList(
  user: SignedInUser,
  timeZone: string,
  listId: string,
): Promise<LoadedList> {
  const t = await getTranslations("shopping");
  const groupName = await getTranslations("shoppingGroups");

  let loaded: { trip: CurrentTrip; members: Awaited<ReturnType<typeof listMembers>> };
  try {
    loaded = await withUserTransaction(user, async (tx) => ({
      trip: await getCurrentTrip(tx, listId),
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
      checked: item.checkedAt !== null,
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

  return {
    list: trip.list,
    tripId: trip.trip.id,
    title: listName(
      trip.list,
      { supermarket: t("supermarketList"), quickList: (date) => t("quickListName", { date }) },
      timeZone,
    ),
    userText: !trip.list.isMain && trip.list.name !== null,
    count: t("itemCount", { count: trip.itemCount }),
    groups,
    groupOptions: GROUP_KEYS.map((key) => ({ value: key, label: groupName(key) })),
  };
}

/** Whether anything is in the cart: "Finish shopping" shows only then (spec, edge cases). */
export function hasChecked(list: LoadedList): boolean {
  return list.groups.some((group) => group.items.some((item) => item.checked));
}

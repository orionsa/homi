import "server-only";

import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { photoUrl } from "@/lib/photos/paths";
import { listMembers } from "@/modules/identity";
import {
  GROUP_KEYS,
  getCurrentTrip,
  isShoppingError,
  listEnded,
  type CurrentTrip,
} from "@/modules/shopping";
import { firstWord, memberLabels, type MemberColor, type SelectOption } from "@/ui";

import { isTyped, listName } from "../../list-name";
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
  /** Who is going shopping (AC-6.1); null when nobody is. */
  shopper: CurrentTrip["shopper"];
};

/** A list of the house that was finished (a quick list) or deleted while a screen showed it. */
export type EndedList = { ended: "finished" | "deleted" };

/**
 * A list's current items for the list page and shopping mode (spec 005,
 * T008, T012): grouped in AC-3.3's order, with who added each, whether it's
 * checked, and the words the screens need. Another house's list, or one
 * that isn't there, is "page not found". A list of the house that was
 * finished or deleted comes back as `EndedList`, so a screen left open on it
 * (it refreshes live) says so (`ListEnded`).
 */
export async function loadList(
  user: SignedInUser,
  timeZone: string,
  listId: string,
): Promise<LoadedList | EndedList> {
  const t = await getTranslations("shopping");
  const groupName = await getTranslations("shoppingGroups");

  let loaded: { trip: CurrentTrip; members: Awaited<ReturnType<typeof listMembers>> };
  try {
    loaded = await withUserTransaction(user, async (tx) => ({
      trip: await getCurrentTrip(tx, listId),
      members: await listMembers(tx),
    }));
  } catch (error) {
    if (!isShoppingError(error) || error.code !== "not-found") throw error;
    const ended = await withUserTransaction(user, (tx) => listEnded(tx, listId));
    if (ended) return { ended };
    notFound();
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
    userText: isTyped(trip.list),
    count: t("itemCount", { count: trip.itemCount }),
    groups,
    groupOptions: GROUP_KEYS.map((key) => ({ value: key, label: groupName(key) })),
    shopper: trip.shopper,
  };
}

/**
 * Why the caller can't finish (AC-2.4): nobody is going shopping yet, or
 * someone else is, by first name.
 */
export function notGoingText(
  t: Awaited<ReturnType<typeof getTranslations<"shopping">>>,
  shopper: LoadedList["shopper"],
): string {
  return shopper
    ? t("finish.notGoingOther", { name: firstWord(shopper.name) })
    : t("finish.notGoingNobody");
}

/** Whether anything is in the cart: "Finish shopping" shows only then (spec, edge cases). */
export function hasChecked(list: LoadedList): boolean {
  return list.groups.some((group) => group.items.some((item) => item.checked));
}

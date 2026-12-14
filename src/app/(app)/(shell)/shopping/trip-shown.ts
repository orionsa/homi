import "server-only";

import { getTranslations } from "next-intl/server";

import { formatDay, formatMoney, isolate } from "@/lib/format";
import { todayIn } from "@/lib/months";
import { photoUrl } from "@/lib/photos/paths";
import type { TripAmount, TripSummary } from "@/modules/shopping";
import type { MemberColor, MoneyRowStatus } from "@/ui";

import { listName } from "./list-name";

/**
 * How history and a trip's page show a trip (spec 005, AC-5.1, AC-5.3):
 * its list's name, the day it was finished in the house's time zone, the
 * store, who finished it, and money's current amounts, marked when they
 * were changed or deleted in money.
 */
export async function tripWords(timeZone: string) {
  const t = await getTranslations("shopping");
  const h = await getTranslations("shopping.history");
  const words = {
    supermarket: t("supermarketList"),
    quickList: (date: string) => t("quickListName", { date }),
  };

  /** "Must ₪412.30", or "Must: deleted in money". */
  const side = (label: "must" | "notMust", amount: TripAmount): MoneyRowStatus => {
    if (amount.deleted) return { label: h(`${label}Deleted`), tone: "estimate" };
    return { label: h(label, { amount: formatMoney(amount.amount) }), tone: "neutral" };
  };

  return {
    listTitle: (trip: TripSummary) => listName(trip.list, words, timeZone),
    day: (trip: TripSummary) => formatDay(todayIn(timeZone, trip.finishedAt)),
    // Typed names keep their own direction inside the line (isolate).
    who: (trip: TripSummary) =>
      trip.finishedBy
        ? trip.finishedBy.former
          ? h("former", { name: isolate(trip.finishedBy.name) })
          : isolate(trip.finishedBy.name)
        : h("unknown"),
    store: (trip: TripSummary) => (trip.storeName ? isolate(trip.storeName) : h("noStore")),
    person: (trip: TripSummary) =>
      trip.finishedBy
        ? {
            name: trip.finishedBy.name,
            color: trip.finishedBy.color as MemberColor,
            photoUrl: photoUrl(trip.finishedBy.photoPath),
          }
        : undefined,
    statuses: (trip: TripSummary): MoneyRowStatus[] => [
      side("must", trip.must),
      side("notMust", trip.notMust),
      ...(trip.must.changed || trip.notMust.changed
        ? [{ label: h("changed"), tone: "info" as const }]
        : []),
    ],
  };
}

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { ShoppingError } from "../errors";
import { GROUP_KEYS, groupOrder, type GroupKey } from "../groups";
import { TRIP_ITEM_COLUMNS, toTripItem, type TripItem } from "../items";
import { idSchema } from "../schemas";
import { summaries, tripQuery, type TripSummary } from "./listTrips";

export type TripDetails = TripSummary & {
  /** Checked items, then the others, each by group in AC-3.3's order. */
  bought: { group: GroupKey; items: TripItem[] }[];
  notBought: { group: GroupKey; items: TripItem[] }[];
};

/**
 * One finished trip (spec 005, AC-5.2, AC-5.3; research R5): as in history,
 * plus its items, split into bought (checked) and not bought, with its
 * expenses' ids and money's current amounts ("changed in money", "deleted in
 * money"). A deleted list's trips stay (AC-3.6). A trip of another house,
 * an unfinished one, or an id that isn't one: `not-found`.
 */
export async function getTrip(tx: Transaction, tripId: unknown): Promise<TripDetails> {
  const { house } = await requireMember(tx);
  const id = idSchema.safeParse(tripId);
  if (!id.success) throw new ShoppingError("not-found");
  const row = await tripQuery(tx, house.id).where("t.id", "=", id.data).executeTakeFirst();
  if (!row) throw new ShoppingError("not-found");
  const [summary] = await summaries(tx, [row]);

  const items = (
    await tx
      .selectFrom("shopping.trip_items")
      .select(TRIP_ITEM_COLUMNS)
      .where("trip_id", "=", row.id)
      .where("deleted_at", "is", null)
      .orderBy("created_at")
      .orderBy("id")
      .execute()
  ).map(toTripItem);
  const grouped = (chosen: TripItem[]) =>
    GROUP_KEYS.map((group) => ({ group, items: chosen.filter((item) => item.group === group) }))
      .filter((each) => each.items.length > 0)
      .sort((a, b) => groupOrder(a.group) - groupOrder(b.group));

  return {
    ...summary!,
    bought: grouped(items.filter((item) => item.checkedAt !== null)),
    notBought: grouped(items.filter((item) => item.checkedAt === null)),
  };
}

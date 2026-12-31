import type { Transaction } from "@/lib/db/transaction";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { requireMember } from "../current";
import { ShoppingError } from "../errors";
import { GROUP_KEYS, groupOrder, type GroupKey } from "../groups";
import { TRIP_ITEM_COLUMNS, toTripItem, type TripItem } from "../items";
import { idSchema } from "../schemas";

/** An item as the list shows it: who added and who checked it. */
export type ShownItem = TripItem & {
  /** Null when unknown (added by the system, or an erased account). */
  addedByLabel: MemberLabel | null;
  checkedByLabel: MemberLabel | null;
};

export type CurrentTrip = {
  list: {
    id: string;
    kind: "recurring" | "quick";
    isMain: boolean;
    name: string | null;
    categoryId: string | null;
    createdAt: Date;
  };
  trip: { id: string; startedAt: Date };
  /** Groups in AC-3.3's order; only groups with items. */
  groups: { group: GroupKey; items: ShownItem[] }[];
  itemCount: number;
  /** "<name> is going shopping" (AC-6.1); null when nobody is, or they left the house. */
  shopper: (MemberLabel & { id: string; since: Date }) | null;
};

/**
 * A list and its current items (spec 005, AC-1.1, AC-2.1): grouped in
 * AC-3.3's order, and inside a group in the order they were added,
 * those added at the same moment by name. Removed
 * items are left out. Former members keep their name, marked (spec 002,
 * AC-3.7). A list of another house, a deleted or finished one, or an id
 * that isn't one: `not-found`.
 */
export async function getCurrentTrip(tx: Transaction, listId: unknown): Promise<CurrentTrip> {
  const { house } = await requireMember(tx);
  const id = idSchema.safeParse(listId);
  if (!id.success) throw new ShoppingError("not-found");

  const found = await tx
    .selectFrom("shopping.lists as l")
    .innerJoin("shopping.trips as t", "t.list_id", "l.id")
    .select([
      "l.id",
      "l.kind",
      "l.is_main",
      "l.name",
      "l.category_id",
      "l.created_at",
      "t.id as trip_id",
      "t.started_at",
      "t.going_by",
      "t.going_since",
    ])
    .where("l.id", "=", id.data)
    .where("l.house_id", "=", house.id)
    .where("l.deleted_at", "is", null)
    .where("l.archived_at", "is", null)
    .where("t.finished_at", "is", null)
    .where("t.deleted_at", "is", null)
    .executeTakeFirst();
  if (!found) throw new ShoppingError("not-found");

  const items = (
    await tx
      .selectFrom("shopping.trip_items")
      .select(TRIP_ITEM_COLUMNS)
      .where("trip_id", "=", found.trip_id)
      .where("deleted_at", "is", null)
      .orderBy("created_at")
      // Added at the same moment (a list added at once, a new trip's regular
      // items): by name (spec 014, research R3).
      .orderBy("name_key")
      .execute()
  ).map(toTripItem);

  const labels = await getMemberLabels(
    tx,
    [...items.flatMap((item) => [item.createdBy, item.checkedBy]), found.going_by].filter(
      (memberId): memberId is string => memberId !== null,
    ),
  );
  const label = (memberId: string | null) => (memberId ? (labels.get(memberId) ?? null) : null);

  const groups = GROUP_KEYS.map((group) => ({
    group,
    items: items
      .filter((item) => item.group === group)
      .map((item) => ({
        ...item,
        addedByLabel: label(item.createdBy),
        checkedByLabel: label(item.checkedBy),
      })),
  }))
    .filter((each) => each.items.length > 0)
    .sort((a, b) => groupOrder(a.group) - groupOrder(b.group));

  const shopper = label(found.going_by);
  return {
    list: {
      id: found.id,
      kind: found.kind === "quick" ? "quick" : "recurring",
      isMain: found.is_main,
      name: found.name,
      categoryId: found.category_id,
      createdAt: found.created_at,
    },
    trip: { id: found.trip_id, startedAt: found.started_at },
    groups,
    itemCount: items.length,
    shopper:
      shopper && !shopper.former && found.going_by && found.going_since
        ? { ...shopper, id: found.going_by, since: found.going_since }
        : null,
  };
}

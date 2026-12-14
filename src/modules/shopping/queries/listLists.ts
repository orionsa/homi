import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { requireMember } from "../current";

export type ListSummary = {
  id: string;
  kind: "recurring" | "quick";
  /** The Supermarket list: shown first, never deleted. */
  isMain: boolean;
  /**
   * As named. Null on the main list (shown as the translated "Supermarket")
   * and on an unnamed quick list ("Quick list" and its date).
   */
  name: string | null;
  /** A finance category id; recurring lists only. */
  categoryId: string | null;
  createdAt: Date;
  /** The list's current trip; null only if it has none. */
  currentTripId: string | null;
  /** Items on the current trip (not removed ones). */
  itemCount: number;
  /** "<name> is going shopping" (AC-6.1); null when nobody is, or they left the house. */
  shopper: (MemberLabel & { id: string; since: Date }) | null;
};

/**
 * The house's lists (spec 005, AC-1.1, AC-4.1): recurring lists, the
 * Supermarket list first and then in their order, followed by open quick
 * lists, oldest first. Deleted lists and finished (archived) quick lists are
 * left out. Each comes with its current trip and how many items are on it.
 */
export async function listLists(tx: Transaction): Promise<ListSummary[]> {
  const { house } = await requireMember(tx);
  const rows = await tx
    .selectFrom("shopping.lists as l")
    .leftJoin("shopping.trips as t", (join) =>
      join
        .onRef("t.list_id", "=", "l.id")
        .on("t.finished_at", "is", null)
        .on("t.deleted_at", "is", null),
    )
    .select([
      "l.id",
      "l.kind",
      "l.is_main",
      "l.name",
      "l.category_id",
      "l.created_at",
      "t.id as trip_id",
      "t.going_by",
      "t.going_since",
      sql<number>`(select count(*)::int from shopping.trip_items i
        where i.trip_id = t.id and i.deleted_at is null)`.as("item_count"),
    ])
    .where("l.house_id", "=", house.id)
    .where("l.deleted_at", "is", null)
    .where("l.archived_at", "is", null)
    .orderBy("l.is_main", "desc")
    .orderBy(sql`l.kind = 'quick'`)
    .orderBy("l.sort_order")
    .orderBy("l.created_at")
    .orderBy("l.id")
    .execute();

  const labels = await getMemberLabels(
    tx,
    rows.flatMap((row) => (row.going_by ? [row.going_by] : [])),
  );
  return rows.map((row) => {
    const label = row.going_by ? labels.get(row.going_by) : undefined;
    return {
      id: row.id,
      kind: row.kind === "quick" ? "quick" : "recurring",
      isMain: row.is_main,
      name: row.name,
      categoryId: row.category_id,
      createdAt: row.created_at,
      currentTripId: row.trip_id,
      itemCount: row.trip_id ? row.item_count : 0,
      // A former member's sign disappears (spec, edge cases).
      shopper:
        label && !label.former && row.going_by && row.going_since
          ? { ...label, id: row.going_by, since: row.going_since }
          : null,
    };
  });
}

import type { Transaction } from "@/lib/db/transaction";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { requireMember } from "../current";

export type GoingShopping = {
  listId: string;
  /** The list's current trip, the one being gone to. */
  tripId: string;
  list: {
    kind: "recurring" | "quick";
    isMain: boolean;
    /** As in `ListSummary`: null on the main list and an unnamed quick list. */
    name: string | null;
    createdAt: Date;
  };
  shopper: MemberLabel & { id: string; since: Date };
  /** The shopper is the caller: "You're going shopping" (AC-6.2). */
  isMe: boolean;
};

/**
 * Who is going shopping now, for the home screen (spec 005, AC-6.1, AC-6.2;
 * research R8): each open list's current trip with a shopper, Supermarket
 * first, then the others in their order. Only current members: a removed
 * member's sign is gone.
 */
export async function goingShopping(tx: Transaction): Promise<GoingShopping[]> {
  const { house, member } = await requireMember(tx);
  const rows = await tx
    .selectFrom("shopping.trips as t")
    .innerJoin("shopping.lists as l", "l.id", "t.list_id")
    .select([
      "l.id as list_id",
      "t.id as trip_id",
      "l.kind",
      "l.is_main",
      "l.name",
      "l.created_at",
      "t.going_by",
      "t.going_since",
    ])
    .where("t.house_id", "=", house.id)
    .where("t.finished_at", "is", null)
    .where("t.deleted_at", "is", null)
    .where("t.going_by", "is not", null)
    .where("l.deleted_at", "is", null)
    .where("l.archived_at", "is", null)
    .orderBy("l.is_main", "desc")
    .orderBy("l.sort_order")
    .orderBy("l.created_at")
    .orderBy("l.id")
    .execute();
  const labels = await getMemberLabels(
    tx,
    rows.map((row) => row.going_by!),
  );
  return rows.flatMap((row) => {
    const label = labels.get(row.going_by!);
    if (!label || label.former || !row.going_since) return [];
    return [
      {
        listId: row.list_id,
        tripId: row.trip_id,
        list: {
          kind: row.kind === "quick" ? ("quick" as const) : ("recurring" as const),
          isMain: row.is_main,
          name: row.name,
          createdAt: row.created_at,
        },
        shopper: { ...label, id: row.going_by!, since: row.going_since },
        isMe: row.going_by === member.id,
      },
    ];
  });
}

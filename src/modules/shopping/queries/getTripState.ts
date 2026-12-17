import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";

/** A shopping trip as it is now, in short (spec 008, contracts/notifications-module.md). */
export type TripState = {
  id: string;
  listId: string;
  /** Who is going shopping now, or null. */
  goingBy: string | null;
  finished: boolean;
  /** The trip or its list was deleted. */
  deleted: boolean;
};

/**
 * A trip of the caller's house as it is now (spec 008, AC-2.7): whether a
 * "going shopping" notification's "Open list" still applies. Null for an
 * unknown id or another house's trip.
 */
export async function getTripState(tx: Transaction, tripId: unknown): Promise<TripState | null> {
  const parsed = idSchema.safeParse(tripId);
  if (!parsed.success) return null;
  const { house } = await requireMember(tx);
  const row = await tx
    .selectFrom("shopping.trips as t")
    .innerJoin("shopping.lists as l", "l.id", "t.list_id")
    .select([
      "t.id",
      "t.list_id",
      "t.going_by",
      "t.finished_at",
      "t.deleted_at",
      "l.deleted_at as list_deleted_at",
    ])
    .where("t.id", "=", parsed.data)
    .where("t.house_id", "=", house.id)
    .executeTakeFirst();
  if (!row) return null;
  return {
    id: row.id,
    listId: row.list_id,
    goingBy: row.going_by,
    finished: row.finished_at !== null,
    deleted: row.deleted_at !== null || row.list_deleted_at !== null,
  };
}

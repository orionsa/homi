import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors, ShoppingError } from "../errors";
import { idSchema } from "../schemas";

/**
 * "I'm going shopping" and "Not going after all" (spec 005, AC-6.1;
 * research R8). Going: the caller becomes the trip's shopper, from now
 * (if someone else was going, the last to say so is shown). Not going:
 * clears the sign, only when it's the caller's own; otherwise nothing
 * changes. Finishing the trip clears it too (finishTrip). A trip that isn't
 * the house's current one: `not-found`, or `not-current` once finished.
 */
export async function setGoing(tx: Transaction, tripId: unknown, going: boolean): Promise<void> {
  const { house, member } = await requireMember(tx);
  const id = idSchema.parse(tripId);
  const trip = await tx
    .selectFrom("shopping.trips as t")
    .innerJoin("shopping.lists as l", "l.id", "t.list_id")
    .select(["t.id", "t.finished_at", "t.going_by"])
    .where("t.id", "=", id)
    .where("t.house_id", "=", house.id)
    .where("t.deleted_at", "is", null)
    .where("l.deleted_at", "is", null)
    .forUpdate("t")
    .executeTakeFirst();
  if (!trip) throw new ShoppingError("not-found");
  if (trip.finished_at !== null) throw new ShoppingError("not-current");
  if (!going && trip.going_by !== member.id) return;
  if (going && trip.going_by === member.id) return;
  await refusalsAsShoppingErrors(() =>
    tx
      .updateTable("shopping.trips")
      .set(
        going
          ? { going_by: member.id, going_since: sql<Date>`now()` }
          : { going_by: null, going_since: null },
      )
      .where("id", "=", trip.id)
      .execute(),
  );
}

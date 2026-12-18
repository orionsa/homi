import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { getMemberLabels, listAdults } from "@/modules/identity";
import { enqueue, withdraw } from "@/modules/notifications";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors, ShoppingError } from "../errors";
import { idSchema } from "../schemas";

/**
 * "I'm going shopping" and "Not going after all" (spec 005, AC-6.1;
 * research R8). Going: the caller becomes the trip's shopper, from now
 * (if another current member is going already: `someone-going`, so nobody's
 * sign is taken over from a stale screen). Not going:
 * clears the sign, only when it's the caller's own; otherwise nothing
 * changes. Finishing the trip clears it too (finishTrip). A trip that isn't
 * the house's current one: `not-found`, or `not-current` once finished.
 *
 * Spec 008: going tells every other adult (AC-3.5); not going takes it back
 * if it hasn't been pushed yet (AC-5.6).
 */
export async function setGoing(tx: Transaction, tripId: unknown, going: unknown): Promise<void> {
  const { house, member } = await requireMember(tx);
  const id = idSchema.parse(tripId);
  const goes = z.boolean().parse(going);
  const trip = await tx
    .selectFrom("shopping.trips as t")
    .innerJoin("shopping.lists as l", "l.id", "t.list_id")
    .select([
      "t.id",
      "t.finished_at",
      "t.going_by",
      "l.id as list_id",
      "l.name",
      "l.is_main",
      "l.created_at as list_created_at",
    ])
    .where("t.id", "=", id)
    .where("t.house_id", "=", house.id)
    .where("t.deleted_at", "is", null)
    .where("l.deleted_at", "is", null)
    .forUpdate("t")
    .executeTakeFirst();
  if (!trip) throw new ShoppingError("not-found");
  if (trip.finished_at !== null) throw new ShoppingError("not-current");
  if (!goes && trip.going_by !== member.id) return;
  if (goes && trip.going_by === member.id) return;
  if (goes && trip.going_by !== null) {
    const shopper = (await getMemberLabels(tx, [trip.going_by])).get(trip.going_by);
    if (shopper && !shopper.former) throw new ShoppingError("someone-going");
  }
  await refusalsAsShoppingErrors(() =>
    tx
      .updateTable("shopping.trips")
      .set(
        goes
          ? { going_by: member.id, going_since: sql<Date>`now()` }
          : { going_by: null, going_since: null },
      )
      .where("id", "=", trip.id)
      .execute(),
  );
  if (!goes) {
    // Spec 008 (R5, AC-5.6): "going shopping" no longer applies.
    await withdraw(tx, { subject: { type: "trip", id: trip.id }, types: ["going_shopping"] });
    return;
  }
  // Spec 008 (AC-3.5): every other adult hears of it, with "Open list".
  await enqueue(tx, {
    houseId: house.id,
    recipients: await listAdults(tx, house.id),
    actorMemberId: member.id,
    type: "going_shopping",
    subject: { type: "trip", id: trip.id },
    params: {
      list: trip.name,
      main: trip.name === null && trip.is_main,
      madeOn: todayIn(house.timeZone, trip.list_created_at),
    },
    link: `/shopping/lists/${trip.list_id}`,
    actions: ["open_list"],
  });
}

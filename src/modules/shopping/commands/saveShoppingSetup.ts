import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { finishSetupStep } from "@/modules/identity";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors, ShoppingError } from "../errors";
import { nameKey } from "../names";
import { saveShoppingSetupSchema } from "../schemas";

/**
 * Saves the "Shopping" setup step (spec 005, AC-7.2, AC-7.3; research R9):
 * each item becomes a regular item of the house's Supermarket list and is
 * put on its current list, then the step is finished (identity, in the same
 * transaction). Names are compared ignoring case and extra spaces, and
 * nothing is added twice: a name that's a regular item already keeps it as
 * it is (and goes on the current list from it), and a name the current list
 * already shows stays as it is there. So saving the step again, or with
 * items added since, adds nothing twice. Admins only (`not-allowed`), as the
 * step is the house's.
 */
export async function saveShoppingSetup(tx: Transaction, input: unknown): Promise<void> {
  const { house, member } = await requireMember(tx);
  if (member.role !== "admin") throw new ShoppingError("not-allowed");
  const { items } = saveShoppingSetupSchema.parse(input);

  // The Supermarket list, locked like a list change, then its current trip.
  const list = await tx
    .selectFrom("shopping.lists")
    .select("id")
    .where("house_id", "=", house.id)
    .where("is_main", "=", true)
    .where("deleted_at", "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!list) throw new ShoppingError("not-found");
  const trip = await tx
    .selectFrom("shopping.trips")
    .select("id")
    .where("list_id", "=", list.id)
    .where("finished_at", "is", null)
    .where("deleted_at", "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!trip) throw new ShoppingError("not-found");

  // The same name twice in what was sent counts once (the first one).
  const seen = new Set<string>();
  const unique = items.filter((item) => {
    const key = nameKey(item.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  await refusalsAsShoppingErrors(async () => {
    const { last } = await tx
      .selectFrom("shopping.regular_items")
      .select((eb) => eb.fn.coalesce(eb.fn.max("sort_order"), eb.lit(0)).as("last"))
      .where("list_id", "=", list.id)
      .executeTakeFirstOrThrow();
    let order = Number(last);
    for (const item of unique) {
      const added = await tx
        .insertInto("shopping.regular_items")
        .values({
          house_id: house.id,
          list_id: list.id,
          name: item.name,
          group_key: item.group,
          default_quantity: item.quantity ?? null,
          is_not_must: item.isNotMust,
          sort_order: order + 1,
        })
        .onConflict((conflict) =>
          conflict.columns(["list_id", "name_key"]).where("deleted_at", "is", null).doNothing(),
        )
        .returning(["id", "name", "group_key", "default_quantity", "is_not_must"])
        .executeTakeFirst();
      if (added) order += 1;
      // A regular item of that name already: it stays as it is, and goes on
      // the current list as it would on a new one.
      // (Found by the database's own lower case, as the unique index compares.)
      const regular =
        added ??
        (await tx
          .selectFrom("shopping.regular_items")
          .select(["id", "name", "group_key", "default_quantity", "is_not_must"])
          .where("list_id", "=", list.id)
          .where("name_key", "=", sql<string>`lower(${item.name})`)
          .where("deleted_at", "is", null)
          .executeTakeFirst());
      if (!regular) continue;
      await tx
        .insertInto("shopping.trip_items")
        .values({
          house_id: house.id,
          trip_id: trip.id,
          name: regular.name,
          group_key: regular.group_key,
          quantity: regular.default_quantity,
          is_not_must: regular.is_not_must,
          regular_item_id: regular.id,
          note: null,
        })
        .onConflict((conflict) =>
          conflict.columns(["trip_id", "name_key"]).where("deleted_at", "is", null).doNothing(),
        )
        .execute();
    }
  });
  await finishSetupStep(tx, "shopping");
}

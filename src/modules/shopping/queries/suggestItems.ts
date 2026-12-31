import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { ShoppingError } from "../errors";
import { DEFAULT_GROUP, type GroupKey } from "../groups";
import { groupsOfNames } from "../known-items";
import { nameKey } from "../names";
import { idSchema } from "../schemas";

export type Suggestion = {
  name: string;
  group: GroupKey;
  /** A regular item's default quantity; null otherwise. */
  defaultQuantity: string | null;
  isNotMust: boolean;
  /** Set for one of the list's regular items: adding it passes this on. */
  regularItemId: string | null;
};

/** Suggestions start from this many characters (research R3). */
export const SUGGEST_FROM = 2;
const MAX_SUGGESTIONS = 8;

/**
 * What to suggest while an adult types an item name (spec 005, AC-1.2;
 * research R3): the list's regular items and the names the house has put on
 * any trip, whose name contains the typed text, ignoring case and extra
 * spaces. The most used first (the number of trips a name was on), the
 * list's regular items first when equal, then by name. Names already on the
 * list's current trip are left out. At most 8; none under 2 characters.
 *
 * A regular item is suggested as it is set up now; another name with its
 * most recent spelling. The group is the one adding it gives (spec 014,
 * research R4).
 */
export async function suggestItems(
  tx: Transaction,
  listId: unknown,
  text: unknown,
): Promise<Suggestion[]> {
  const { house } = await requireMember(tx);
  const id = idSchema.safeParse(listId);
  if (!id.success) throw new ShoppingError("not-found");
  // Best effort while typing: no more than a name can hold is looked for.
  const typed = nameKey(z.string().parse(text)).slice(0, 60);

  const list = await tx
    .selectFrom("shopping.lists as l")
    .leftJoin("shopping.trips as t", (join) =>
      join
        .onRef("t.list_id", "=", "l.id")
        .on("t.finished_at", "is", null)
        .on("t.deleted_at", "is", null),
    )
    .select(["l.id", "t.id as trip_id"])
    .where("l.id", "=", id.data)
    .where("l.house_id", "=", house.id)
    .where("l.deleted_at", "is", null)
    .where("l.archived_at", "is", null)
    .executeTakeFirst();
  // As getCurrentTrip: only a list with a current trip.
  if (!list?.trip_id) throw new ShoppingError("not-found");
  if (typed.length < SUGGEST_FROM) return [];

  // strpos, not LIKE: the typed text needs no escaping.
  const { rows } = await sql<{
    name: string;
    default_quantity: string | null;
    is_not_must: boolean;
    regular_item_id: string | null;
  }>`
    with used as (
      select i.name_key, count(distinct i.trip_id)::int as trips
      from shopping.trip_items i
      where i.house_id = ${house.id} and i.deleted_at is null
        and strpos(i.name_key, ${typed}) > 0
      group by i.name_key
    ),
    regular as (
      select r.id, r.name, r.name_key, r.default_quantity, r.is_not_must
      from shopping.regular_items r
      where r.list_id = ${list.id} and r.house_id = ${house.id} and r.deleted_at is null
        and strpos(r.name_key, ${typed}) > 0
    ),
    latest as (
      select distinct on (i.name_key) i.name_key, i.name
      from shopping.trip_items i
      where i.house_id = ${house.id} and i.deleted_at is null
        and strpos(i.name_key, ${typed}) > 0
      order by i.name_key, i.created_at desc, i.id desc
    ),
    keys as (
      select name_key from used union select name_key from regular
    )
    select
      coalesce(r.name, l.name) as name,
      r.default_quantity,
      coalesce(r.is_not_must, false) as is_not_must,
      r.id as regular_item_id
    from keys k
    left join used u on u.name_key = k.name_key
    left join regular r on r.name_key = k.name_key
    left join latest l on l.name_key = k.name_key
    where not exists (
      select 1 from shopping.trip_items c
      where c.trip_id = ${list.trip_id} and c.deleted_at is null and c.name_key = k.name_key
    )
    order by coalesce(u.trips, 0) desc, (r.id is not null) desc, k.name_key
    limit ${MAX_SUGGESTIONS}`.execute(tx);

  const groups = await groupsOfNames(tx, {
    houseId: house.id,
    listId: list.id,
    nameKeys: rows.map((row) => nameKey(row.name)),
  });
  return rows.map((row) => ({
    name: row.name,
    group: groups.get(nameKey(row.name)) ?? DEFAULT_GROUP,
    defaultQuantity: row.default_quantity,
    isNotMust: row.is_not_must,
    regularItemId: row.regular_item_id,
  }));
}

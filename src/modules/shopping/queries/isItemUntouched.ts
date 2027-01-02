import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";

/**
 * Whether nobody changed an item since it was saved, and its trip is still
 * going (spec 016, AC-4.2; research R11): not edited, in the cart, removed or
 * bought. `since` is the database's own text of the moment: its times are finer
 * than JavaScript's, so they're compared there.
 */
export async function isItemUntouched(
  tx: Transaction,
  id: string,
  since: string,
): Promise<boolean> {
  const { house } = await requireMember(tx);
  const itemId = idSchema.parse(id);
  const { rows } = await sql<{ untouched: boolean }>`
    select exists (
      select 1 from shopping.trip_items i
      join shopping.trips t on t.id = i.trip_id and t.house_id = i.house_id
      where i.id = ${itemId} and i.house_id = ${house.id} and i.deleted_at is null
        and i.updated_at = ${since}::timestamptz
        and t.finished_at is null and t.deleted_at is null
    ) as untouched`.execute(tx);
  return rows[0]!.untouched;
}

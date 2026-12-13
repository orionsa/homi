import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors } from "../errors";
import { createQuickListSchema } from "../schemas";

/**
 * A quick list (spec 005, AC-4.1; research R7): a list of its own kind with
 * an optional name, no category and no regular items, and its one trip,
 * empty. Returns the list's id. A name is unique among the house's open
 * lists, recurring or quick (`name-taken`); unnamed ones are fine.
 */
export async function createQuickList(tx: Transaction, input: unknown): Promise<string> {
  const { house } = await requireMember(tx);
  const { name } = createQuickListSchema.parse(input ?? {});
  return refusalsAsShoppingErrors(async () => {
    const { id } = await tx
      .insertInto("shopping.lists")
      .values({ house_id: house.id, kind: "quick", name })
      .returning("id")
      .executeTakeFirstOrThrow();
    await tx.insertInto("shopping.trips").values({ house_id: house.id, list_id: id }).execute();
    return id;
  });
}

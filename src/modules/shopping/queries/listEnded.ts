import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";

/**
 * Why a list of the house can't be shown any more (spec 005, AC-2.9, AC-4.3,
 * AC-4.4): "finished" for a finished quick list, "deleted" for a deleted
 * list; null when it's open, or isn't a list of the house at all. Lets a
 * screen left open on it say so, instead of "page not found".
 */
export async function listEnded(
  tx: Transaction,
  listId: unknown,
): Promise<"finished" | "deleted" | null> {
  const { house } = await requireMember(tx);
  const id = idSchema.safeParse(listId);
  if (!id.success) return null;
  const row = await tx
    .selectFrom("shopping.lists")
    .select(["deleted_at", "archived_at"])
    .where("id", "=", id.data)
    .where("house_id", "=", house.id)
    .executeTakeFirst();
  if (!row) return null;
  if (row.deleted_at !== null) return "deleted";
  if (row.archived_at !== null) return "finished";
  return null;
}

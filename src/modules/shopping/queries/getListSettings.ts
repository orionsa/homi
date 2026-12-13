import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { ShoppingError } from "../errors";
import type { GroupKey } from "../groups";
import { idSchema } from "../schemas";

export type RegularItem = {
  id: string;
  name: string;
  group: GroupKey;
  defaultQuantity: string | null;
  isNotMust: boolean;
};

export type ListSettings = {
  id: string;
  isMain: boolean;
  /** Null on Supermarket when it keeps its translated name. */
  name: string | null;
  categoryId: string | null;
  /** In their order (AC-3.1). */
  regularItems: RegularItem[];
};

/**
 * A recurring list's settings (spec 005, AC-3.1, AC-3.5): its name, money
 * category and regular items. A quick list, a deleted one or another house's
 * is `not-found`.
 */
export async function getListSettings(tx: Transaction, listId: unknown): Promise<ListSettings> {
  const { house } = await requireMember(tx);
  const parsed = idSchema.safeParse(listId);
  if (!parsed.success) throw new ShoppingError("not-found");
  const list = await tx
    .selectFrom("shopping.lists")
    .select(["id", "is_main", "name", "category_id"])
    .where("id", "=", parsed.data)
    .where("house_id", "=", house.id)
    .where("kind", "=", "recurring")
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!list) throw new ShoppingError("not-found");
  const items = await tx
    .selectFrom("shopping.regular_items")
    .select(["id", "name", "group_key", "default_quantity", "is_not_must"])
    .where("list_id", "=", list.id)
    .where("deleted_at", "is", null)
    .orderBy("sort_order")
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  return {
    id: list.id,
    isMain: list.is_main,
    name: list.name,
    categoryId: list.category_id,
    regularItems: items.map((item) => ({
      id: item.id,
      name: item.name,
      group: item.group_key as GroupKey,
      defaultQuantity: item.default_quantity,
      isNotMust: item.is_not_must,
    })),
  };
}

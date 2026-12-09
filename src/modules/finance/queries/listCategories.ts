import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import type { DefaultCategoryKey } from "../schemas";

export type Category = {
  id: string;
  /** The house's own name, as typed; null for a default category that wasn't renamed. */
  name: string | null;
  /**
   * For a default category: its key. When `name` is null, the page shows the
   * translation of `financeCategories.<defaultKey>` in the person's language.
   */
  defaultKey: DefaultCategoryKey | null;
  emoji: string;
  color: number;
  hidden: boolean;
};

/**
 * The caller's house's categories, in the house's order (spec 003, AC-7.1,
 * AC-7.3). Hidden ones are left out unless asked for (pickers leave them out,
 * settings show them, AC-7.4).
 */
export async function listCategories(
  tx: Transaction,
  options: { includeHidden?: boolean } = {},
): Promise<Category[]> {
  const { house } = await requireMember(tx);
  let query = tx
    .selectFrom("finance.categories")
    .select(["id", "name", "default_key", "emoji", "color", "hidden"])
    .where("house_id", "=", house.id)
    .where(notDeleted("deleted_at"))
    .orderBy("sort_order")
    .orderBy("id");
  if (!options.includeHidden) query = query.where("hidden", "=", false);
  const rows = await query.execute();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    defaultKey: row.default_key as DefaultCategoryKey | null,
    emoji: row.emoji,
    color: row.color,
    hidden: row.hidden,
  }));
}

import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { refusalsAsShoppingErrors } from "../errors";
import { changeItem, lockCurrentItem, type TripItem } from "../items";
import { idSchema } from "../schemas";

/**
 * Checks an item in shopping mode, or unchecks it (spec 005, AC-2.2):
 * checking records who and when; unchecking clears both. When two adults
 * check it, the later check wins (spec, edge cases). A finished trip:
 * `not-current`.
 */
export async function setChecked(
  tx: Transaction,
  itemId: unknown,
  checked: unknown,
): Promise<TripItem> {
  const current = await requireMember(tx);
  const id = idSchema.parse(itemId);
  const check = z.boolean().parse(checked);
  const item = await lockCurrentItem(tx, current.house.id, id);
  return refusalsAsShoppingErrors(() =>
    changeItem(
      tx,
      item.id,
      check
        ? { checked_at: sql<Date>`now()`, checked_by: current.member.id }
        : { checked_at: null, checked_by: null },
    ),
  );
}

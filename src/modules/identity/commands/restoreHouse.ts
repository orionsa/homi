import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { refusalsAsIdentityErrors } from "../errors";
import { idSchema } from "../schemas";

/**
 * Brings back a deleted house (spec 002, AC-5.3, AC-5.4, FR-022, FR-023):
 * for one of its admins at the time of deletion, within 30 days, while they
 * have no house. The house and its records come back unchanged; members who
 * meanwhile joined or created another house stay "former member". Anything
 * else is "not-restorable", whatever the reason (identity.restore_house,
 * migration 0009).
 */
export async function restoreHouse(tx: Transaction, houseId: string): Promise<void> {
  const id = idSchema.parse(houseId);
  await refusalsAsIdentityErrors(() => sql`select identity.restore_house(${id}::uuid)`.execute(tx));
}

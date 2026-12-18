import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { houseDefaultsOf } from "../reminders";
import type { HouseDefaults } from "../schemas";

/**
 * The caller's house's reminder defaults for new tasks and events (spec 008,
 * AC-4.5): what the forms start from, and what House settings shows.
 */
export async function getHouseDefaults(tx: Transaction): Promise<HouseDefaults> {
  const { house } = await requireMember(tx);
  return houseDefaultsOf(tx, house.id);
}

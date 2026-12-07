import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

/**
 * Whether the signed-in person may create a house: their email is on the
 * allowlist (spec 002, FR-002, AC-1.10; research R1). The database checks it
 * again when the house is created.
 */
export async function mayCreateHouse(tx: Transaction): Promise<boolean> {
  const result = await sql<{ allowed: boolean }>`
    select platform.may_create_house() as allowed`.execute(tx);
  return result.rows[0]?.allowed === true;
}

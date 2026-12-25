import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { refusalsAsIdentityErrors } from "../errors";
import { createHouseSchema } from "../schemas";

/**
 * Creates a house with the signed-in person as its only member, an admin
 * (spec 002, FR-003, FR-004, AC-1.2). The database function checks the
 * allowlist and that they have no house yet (identity.create_house, research
 * R2); refusals come back as IdentityError ("not-on-allowlist",
 * "already-in-house"). Bad input throws before the database is touched.
 */
export async function createHouse(
  tx: Transaction,
  input: unknown,
): Promise<{ houseId: string; memberId: string }> {
  const house = createHouseSchema.parse(input);
  const result = await refusalsAsIdentityErrors(() =>
    sql<{ house_id: string; member_id: string }>`
      select house_id, member_id from identity.create_house(
        ${house.name}, ${house.emoji}, ${house.accentPalette}, ${house.look},
        ${house.displayName}, ${house.color}::smallint)`.execute(tx),
  );
  const row = result.rows[0];
  if (!row) throw new Error("create_house returned nothing.");
  return { houseId: row.house_id, memberId: row.member_id };
}

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

export type RestorableHouse = {
  id: string;
  name: string;
  emoji: string | null;
  deletedAt: Date;
};

/**
 * Houses the signed-in person may restore from the create-or-join screen
 * (spec 002, AC-5.3, AC-5.5): deleted less than 30 days ago, while they were
 * one of its admins, and only while they have no house now. Newest first.
 * The database decides (identity.restorable_houses, migration 0009).
 */
export async function listRestorableHouses(tx: Transaction): Promise<RestorableHouse[]> {
  const result = await sql<{
    id: string;
    name: string;
    emoji: string | null;
    deleted_at: Date;
  }>`select id, name, emoji, deleted_at from identity.restorable_houses()`.execute(tx);
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    deletedAt: new Date(row.deleted_at),
  }));
}

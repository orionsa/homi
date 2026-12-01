import { sql, type RawBuilder, type SqlBool } from "kysely";

import type { Transaction } from "./transaction";
import type { DB } from "./types";

/**
 * Soft delete (spec 001, FR-024; research R10). Rows are never physically
 * deleted: a row is "deleted" when deleted_at is set, and restored when it's
 * cleared. The database stamps deleted_by and writes the audit entry; these
 * helpers only set or clear deleted_at.
 *
 * House isolation still applies: inside a user transaction, a row of another
 * house is simply not found, so these return false.
 */

/** Tables that can be soft-deleted (every household table). */
export type SoftDeletableTable = {
  [T in keyof DB]: DB[T] extends { deleted_at: unknown; id: unknown } ? T : never;
}[keyof DB];

/** Marks a row deleted. True if a row was changed; false if not found or already deleted. */
export async function softDelete(
  tx: Transaction,
  table: SoftDeletableTable,
  id: string,
): Promise<boolean> {
  const result = await sql`
    update ${sql.table(table)} set deleted_at = now()
    where id = ${id} and deleted_at is null`.execute(tx);
  return (result.numAffectedRows ?? 0n) > 0n;
}

/** Brings a deleted row back intact. True if a row was changed; false if not found or not deleted. */
export async function restore(
  tx: Transaction,
  table: SoftDeletableTable,
  id: string,
): Promise<boolean> {
  const result = await sql`
    update ${sql.table(table)} set deleted_at = null
    where id = ${id} and deleted_at is not null`.execute(tx);
  return (result.numAffectedRows ?? 0n) > 0n;
}

/**
 * The default filter for reads: only rows that aren't deleted. Use it in
 * every query unless the screen is about deleted items (for example "restore").
 *   .where(notDeleted("m.deleted_at"))
 */
export function notDeleted(column = "deleted_at"): RawBuilder<SqlBool> {
  return sql<SqlBool>`${sql.ref(column)} is null`;
}

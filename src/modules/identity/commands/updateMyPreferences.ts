import { sql } from "kysely";

import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { updateMyPreferencesSchema, type Language, type ThemePreference } from "../schemas";

/**
 * Changes the signed-in member's own language and/or theme (FR-012, AC-1.4,
 * AC-1.9). The input is checked first; the database also allows only these
 * two columns, only on the member's own row. Throws if they have no house.
 */
export async function updateMyPreferences(
  tx: Transaction,
  input: unknown,
): Promise<{ language: Language; theme: ThemePreference }> {
  const changes = updateMyPreferencesSchema.parse(input);
  const updated = await tx
    .updateTable("identity.members")
    .set(changes)
    .where("user_id", "=", sql<string>`auth.uid()`)
    .where("removed_at", "is", null)
    .where(notDeleted())
    .returning(["language", "theme"])
    .executeTakeFirst();
  if (!updated) {
    throw new Error("No active membership to update.");
  }
  return { language: updated.language as Language, theme: updated.theme as ThemePreference };
}

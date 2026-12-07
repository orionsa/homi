import { sql } from "kysely";

import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { updateMyProfileSchema, type Language, type ThemePreference } from "../schemas";

export type MyProfile = {
  displayName: string;
  color: number;
  language: Language;
  theme: ThemePreference;
};

/**
 * Changes the signed-in member's own display name, colour, language and look
 * (spec 002, FR-016, AC-4.2, AC-4.3; spec 001, FR-012). The input is checked
 * first; the database allows only these on the member's own row
 * (identity.check_member_change). The photo has its own command,
 * setMemberPhoto, because it's uploaded first.
 */
export async function updateMyProfile(tx: Transaction, input: unknown): Promise<MyProfile> {
  const changes = updateMyProfileSchema.parse(input);
  const updated = await refusalsAsIdentityErrors(() =>
    tx
      .updateTable("identity.members")
      .set({
        display_name: changes.displayName,
        color: changes.color,
        language: changes.language,
        theme: changes.theme,
      })
      .where("user_id", "=", sql<string>`auth.uid()`)
      .where("removed_at", "is", null)
      .where(notDeleted())
      .returning(["display_name", "color", "language", "theme"])
      .executeTakeFirst(),
  );
  if (!updated) throw new IdentityError("not-allowed");
  return {
    displayName: updated.display_name,
    color: updated.color,
    language: updated.language as Language,
    theme: updated.theme as ThemePreference,
  };
}

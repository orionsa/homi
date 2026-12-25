import { sql } from "kysely";

import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import type { Language, Role, ThemePreference } from "../schemas";

export type CurrentMember = {
  member: {
    id: string;
    displayName: string;
    color: number;
    role: Role;
    language: Language;
    theme: ThemePreference;
    photoPath: string | null;
  };
  house: {
    id: string;
    name: string;
    timeZone: string;
    accentPalette: string;
    /** Spec 012: the house's look, as stored; the UI's parseLook reads it. */
    look: string;
    /** Spec 002: one emoji, or null. */
    emoji: string | null;
    /** Spec 002: a path in the photos bucket, or null. */
    coverPhotoPath: string | null;
  };
};

/**
 * The signed-in person's active membership and house, or null if they don't
 * belong to a house (AC-1.8). Runs inside a user transaction, so it can only
 * ever see the person's own house.
 */
export async function getCurrentMember(tx: Transaction): Promise<CurrentMember | null> {
  const row = await tx
    .selectFrom("identity.members as m")
    .innerJoin("identity.houses as h", "h.id", "m.house_id")
    .select([
      "m.id as memberId",
      "m.display_name as displayName",
      "m.color",
      "m.role",
      "m.language",
      "m.theme",
      "m.photo_path as photoPath",
      "h.id as houseId",
      "h.name as houseName",
      "h.time_zone as timeZone",
      "h.accent_palette as accentPalette",
      "h.look as houseLook",
      "h.emoji as houseEmoji",
      "h.cover_photo_path as coverPhotoPath",
    ])
    .where("m.user_id", "=", sql<string>`auth.uid()`)
    .where("m.removed_at", "is", null)
    .where(notDeleted("m.deleted_at"))
    .where(notDeleted("h.deleted_at"))
    .executeTakeFirst();

  if (!row) return null;
  return {
    member: {
      id: row.memberId,
      displayName: row.displayName,
      color: row.color,
      role: row.role as Role,
      language: row.language as Language,
      theme: row.theme as ThemePreference,
      photoPath: row.photoPath,
    },
    house: {
      id: row.houseId,
      name: row.houseName,
      timeZone: row.timeZone,
      accentPalette: row.accentPalette,
      look: row.houseLook,
      emoji: row.houseEmoji,
      coverPhotoPath: row.coverPhotoPath,
    },
  };
}

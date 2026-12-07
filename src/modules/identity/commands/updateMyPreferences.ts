import type { Transaction } from "@/lib/db/transaction";

import { updateMyPreferencesSchema, type Language, type ThemePreference } from "../schemas";
import { updateMyProfile } from "./updateMyProfile";

/**
 * Changes the signed-in member's own language and/or theme (spec 001,
 * FR-012, AC-1.4, AC-1.9). Since spec 002 it's the language-and-look part of
 * updateMyProfile, kept for the profile screen until it moves (T016).
 */
export async function updateMyPreferences(
  tx: Transaction,
  input: unknown,
): Promise<{ language: Language; theme: ThemePreference }> {
  const changes = updateMyPreferencesSchema.parse(input);
  const { language, theme } = await updateMyProfile(tx, changes);
  return { language, theme };
}

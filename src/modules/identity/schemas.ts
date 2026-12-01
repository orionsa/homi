import { z } from "zod";

/**
 * Inputs and values of the identity module (data-model.md "identity").
 * Every value coming from a request is checked with these before use.
 */

/** identity.members.language */
export const languageSchema = z.enum(["he", "en"]);
export type Language = z.infer<typeof languageSchema>;

/** identity.members.theme */
export const themeSchema = z.enum(["system", "light", "dark"]);
export type ThemePreference = z.infer<typeof themeSchema>;

/** identity.members.role */
export const roleSchema = z.enum(["admin", "adult", "kid"]);
export type Role = z.infer<typeof roleSchema>;

/** What a member may change about themselves in this spec (FR-012). */
export const updateMyPreferencesSchema = z
  .object({
    language: languageSchema.optional(),
    theme: themeSchema.optional(),
  })
  .strict()
  .refine((input) => input.language !== undefined || input.theme !== undefined, {
    message: "Nothing to change: give a language, a theme or both.",
  });
export type UpdateMyPreferencesInput = z.infer<typeof updateMyPreferencesSchema>;

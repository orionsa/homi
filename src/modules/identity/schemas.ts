import { z } from "zod";

import { isSingleEmoji } from "@/lib/emoji";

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

// ---- Spec 002: houses and members (specs/002-houses-and-members/data-model.md) ----

/** identity.members.display_name: 1–40 characters, spaces around it removed. */
export const displayNameSchema = z.string().trim().min(1).max(40);

/** identity.houses.name: 1–60 characters, spaces around it removed. */
export const houseNameSchema = z.string().trim().min(1).max(60);

/** identity.houses.emoji: one emoji (research R12), or none. */
export const houseEmojiSchema = z
  .string()
  .refine(isSingleEmoji, { message: "One emoji only." })
  .nullable();

/**
 * identity.houses.accent_palette: the six palettes (the same list as
 * src/ui/palettes.ts; a unit test keeps them equal).
 */
export const accentPaletteSchema = z.enum(["teal", "indigo", "rose", "amber", "emerald", "slate"]);
export type AccentPalette = z.infer<typeof accentPaletteSchema>;

/**
 * identity.houses.look: the two looks of the new design (spec 012; the same
 * list as src/ui/looks.ts; a unit test keeps them equal).
 */
export const lookSchema = z.enum(["ocean", "night"]);
export type Look = z.infer<typeof lookSchema>;

/** identity.members.color: one of the 12 member colours. */
export const memberColorSchema = z.number().int().min(1).max(12);

/** Creating a house: the house step plus the creator's name and colour (FR-003). */
export const createHouseSchema = z
  .object({
    name: houseNameSchema,
    emoji: houseEmojiSchema.default(null),
    accentPalette: accentPaletteSchema.default("teal"),
    look: lookSchema.default("ocean"),
    displayName: displayNameSchema,
    color: memberColorSchema,
  })
  .strict();
export type CreateHouseInput = z.input<typeof createHouseSchema>;

/** identity.setup_steps.step: the onboarding steps of this spec (research R10). */
/** Onboarding steps (spec 002; specs 003 and 005 add "money" and "shopping", house-wide, admins only). */
export const setupStepSchema = z.enum(["you", "members", "money", "shopping", "notifications"]);
export type SetupStep = z.infer<typeof setupStepSchema>;

/** What a member changes about themselves (FR-016, AC-4.2, AC-4.3). */
export const updateMyProfileSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    color: memberColorSchema.optional(),
    language: languageSchema.optional(),
    theme: themeSchema.optional(),
  })
  .strict()
  .refine((input) => Object.values(input).some((value) => value !== undefined), {
    message: "Nothing to change.",
  });
export type UpdateMyProfileInput = z.input<typeof updateMyProfileSchema>;

/** A kid's birth date, as YYYY-MM-DD, not in the future (identity.members.birth_date). */
export const birthDateSchema = z.iso
  .date()
  .refine((date) => date <= new Date().toISOString().slice(0, 10), {
    message: "A birth date can't be in the future.",
  });

/** Adding a kid (spec 002, AC-3.4). */
export const addKidSchema = z
  .object({
    displayName: displayNameSchema,
    color: memberColorSchema,
    birthDate: birthDateSchema.nullable().default(null),
  })
  .strict();
export type AddKidInput = z.input<typeof addKidSchema>;

/**
 * Joining with an invite link (spec 002, AC-2.3): the joiner's name, and a
 * colour if they chose one; without one the database picks one no active
 * member uses (migration 0011, research R12).
 */
export const acceptInviteSchema = z
  .object({
    displayName: displayNameSchema,
    color: memberColorSchema.nullable().default(null),
  })
  .strict();
export type AcceptInviteInput = z.input<typeof acceptInviteSchema>;

/** Editing a kid (spec 002, AC-3.4, AC-4.5): any of name, colour and birth date. */
export const updateKidSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    color: memberColorSchema.optional(),
    birthDate: birthDateSchema.nullable().optional(),
  })
  .strict()
  .refine((input) => Object.values(input).some((value) => value !== undefined), {
    message: "Nothing to change.",
  });
export type UpdateKidInput = z.input<typeof updateKidSchema>;

/** The roles an admin gives a member with a login (FR-012): kids stay kids. */
export const loginRoleSchema = z.enum(["admin", "adult"]);
export type LoginRole = z.infer<typeof loginRoleSchema>;

/** A member's or an invite's id. */
export const idSchema = z.uuid();

/** What an adult or admin changes about the house (spec 002, FR-017, AC-4.1). */
export const updateHouseSchema = z
  .object({
    name: houseNameSchema.optional(),
    emoji: houseEmojiSchema.optional(),
    accentPalette: accentPaletteSchema.optional(),
    look: lookSchema.optional(),
  })
  .strict()
  .refine((input) => Object.values(input).some((value) => value !== undefined), {
    message: "Nothing to change.",
  });
export type UpdateHouseInput = z.input<typeof updateHouseSchema>;

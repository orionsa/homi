// The identity module: houses and the people in them (spec 001, spec 002).
// Other code imports only from here ("@/modules/identity").
export { createHouse } from "./commands/createHouse";
export { finishSetupStep } from "./commands/finishSetupStep";
export { setMemberPhoto } from "./commands/setMemberPhoto";
export { updateMyPreferences } from "./commands/updateMyPreferences";
export { updateMyProfile, type MyProfile } from "./commands/updateMyProfile";
export {
  IDENTITY_ERROR_CODES,
  IdentityError,
  isIdentityError,
  type IdentityErrorCode,
} from "./errors";
export { getCurrentMember, type CurrentMember } from "./queries/getCurrentMember";
export { getSetupChecklist } from "./queries/getSetupChecklist";
export { mayCreateHouse } from "./queries/mayCreateHouse";
export { suggestColor } from "./queries/suggestColor";
export {
  accentPaletteSchema,
  createHouseSchema,
  displayNameSchema,
  houseEmojiSchema,
  houseNameSchema,
  languageSchema,
  memberColorSchema,
  roleSchema,
  setupStepSchema,
  themeSchema,
  updateMyPreferencesSchema,
  updateMyProfileSchema,
  type AccentPalette,
  type CreateHouseInput,
  type Language,
  type Role,
  type SetupStep,
  type ThemePreference,
  type UpdateMyPreferencesInput,
  type UpdateMyProfileInput,
} from "./schemas";

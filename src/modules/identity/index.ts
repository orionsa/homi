// The identity module: houses and the people in them (spec 001, spec 002).
// Other code imports only from here ("@/modules/identity").
export { acceptInvite } from "./commands/acceptInvite";
export { addKid } from "./commands/addKid";
export { createHouse } from "./commands/createHouse";
export { createInvite } from "./commands/createInvite";
export { finishSetupStep } from "./commands/finishSetupStep";
export { setHouseCover } from "./commands/setHouseCover";
export { setMemberPhoto } from "./commands/setMemberPhoto";
export { updateMyPreferences } from "./commands/updateMyPreferences";
export { updateMyProfile, type MyProfile } from "./commands/updateMyProfile";
export {
  IDENTITY_ERROR_CODES,
  IdentityError,
  isIdentityError,
  type IdentityErrorCode,
} from "./errors";
export { isInviteTokenShape } from "./invite-token";
export { getCurrentMember, type CurrentMember } from "./queries/getCurrentMember";
export { getSetupChecklist } from "./queries/getSetupChecklist";
export { mayCreateHouse } from "./queries/mayCreateHouse";
export { previewInvite, type InvitePreview } from "./queries/previewInvite";
export { suggestColor } from "./queries/suggestColor";
export {
  acceptInviteSchema,
  accentPaletteSchema,
  addKidSchema,
  birthDateSchema,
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
  type AcceptInviteInput,
  type AccentPalette,
  type AddKidInput,
  type CreateHouseInput,
  type Language,
  type Role,
  type SetupStep,
  type ThemePreference,
  type UpdateMyPreferencesInput,
  type UpdateMyProfileInput,
} from "./schemas";

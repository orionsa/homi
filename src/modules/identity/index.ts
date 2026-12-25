// The identity module: houses and the people in them (spec 001, spec 002).
// Other code imports only from here ("@/modules/identity").
export { acceptInvite } from "./commands/acceptInvite";
export { addKid } from "./commands/addKid";
export { cancelInvite } from "./commands/cancelInvite";
export { changeRole } from "./commands/changeRole";
export { createHouse } from "./commands/createHouse";
export { createInvite } from "./commands/createInvite";
export { deleteHouse } from "./commands/deleteHouse";
export { finishSetupStep } from "./commands/finishSetupStep";
export { leaveHouse } from "./commands/leaveHouse";
export { removeMember } from "./commands/removeMember";
export { restoreHouse } from "./commands/restoreHouse";
export { setHouseCover } from "./commands/setHouseCover";
export { setMemberPhoto } from "./commands/setMemberPhoto";
export { updateHouse } from "./commands/updateHouse";
export { updateKid } from "./commands/updateKid";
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
export { getMemberLabels, type MemberLabel } from "./queries/getMemberLabels";
export {
  getNotificationProfiles,
  type NotificationProfile,
} from "./queries/getNotificationProfiles";
export { getSetupChecklist } from "./queries/getSetupChecklist";
export { listActiveMemberIds } from "./queries/listActiveMemberIds";
export { listAdults } from "./queries/listAdults";
export { getMemberNames } from "./queries/getMemberNames";
export { listHousesForJobs } from "./queries/listHousesForJobs";
export { listLoginsForJobs, type JobLogin } from "./queries/listLoginsForJobs";
export { listMembers, type HouseMember } from "./queries/listMembers";
export { listPendingInvites, type PendingInvite } from "./queries/listPendingInvites";
export { listRestorableHouses, type RestorableHouse } from "./queries/listRestorableHouses";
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
  idSchema,
  languageSchema,
  loginRoleSchema,
  lookSchema,
  memberColorSchema,
  roleSchema,
  setupStepSchema,
  themeSchema,
  updateHouseSchema,
  updateKidSchema,
  updateMyPreferencesSchema,
  updateMyProfileSchema,
  type AcceptInviteInput,
  type AccentPalette,
  type AddKidInput,
  type CreateHouseInput,
  type Language,
  type LoginRole,
  type Look,
  type Role,
  type SetupStep,
  type ThemePreference,
  type UpdateHouseInput,
  type UpdateKidInput,
  type UpdateMyPreferencesInput,
  type UpdateMyProfileInput,
} from "./schemas";

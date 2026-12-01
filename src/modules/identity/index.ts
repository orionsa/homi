// The identity module (spec 001): houses and the people in them. Other code
// imports only from here ("@/modules/identity").
export { updateMyPreferences } from "./commands/updateMyPreferences";
export { getCurrentMember, type CurrentMember } from "./queries/getCurrentMember";
export {
  languageSchema,
  roleSchema,
  themeSchema,
  updateMyPreferencesSchema,
  type Language,
  type Role,
  type ThemePreference,
  type UpdateMyPreferencesInput,
} from "./schemas";

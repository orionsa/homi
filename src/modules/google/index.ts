// The google module: each adult's own connection to their Google Drive, the
// spreadsheets Homi made for them and their runs (spec 011,
// contracts/google-module.md). Other code imports only from here
// ("@/modules/google").
export { consentAddress } from "./client/consent";
export { GoogleCallError, type GoogleClient, type GoogleGrant } from "./client/google-client";
export { httpGoogleClient } from "./client/http";
export { googleSettings, type GoogleSettings } from "./client/settings";
export { connectDrive } from "./commands/connect";
export { disconnectDrive } from "./commands/disconnect";
export { eraseMember } from "./commands/erase";
export { runExport, startExport } from "./commands/export";
export { setKeepUpToDate } from "./commands/keep";
export {
  refreshDue,
  REFRESH_LIMIT,
  STOP_STARTING_MS,
  type RefreshOptions,
} from "./commands/refresh";
export { releaseMember } from "./commands/release";
export { getExportScreen, type ExportScreen } from "./queries/export-screen";
export { MAX_MONTHS } from "./rules/export-range";
export { GOOGLE_ERROR_CODES, GoogleError, isGoogleError, type GoogleErrorCode } from "./errors";
export {
  isFixedTestHost,
  isProjectPreview,
  readState,
  sameValue,
  signState,
  STATE_MINUTES,
} from "./rules/state";

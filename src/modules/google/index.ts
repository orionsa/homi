// The google module: each adult's own connection to their Google Drive, the
// spreadsheets Homi made for them and their runs (spec 011), and their own
// connection to Google Calendar (spec 013; contracts/google-module.md of both).
// Other code imports only from here ("@/modules/google").
export { chooseSpreadsheetAddress, consentAddress } from "./client/consent";
export { GoogleCallError, type GoogleClient, type GoogleGrant } from "./client/google-client";
export { httpGoogleClient } from "./client/http";
export { sheetReader, TabTooBigError, type SheetReader } from "./client/sheet-reader";
export { googleSettings, type GoogleSettings } from "./client/settings";
export { connectCalendar } from "./commands/calendar/connect";
export { disconnectCalendar } from "./commands/calendar/disconnect";
export { removeCalendars, type RemoveOptions } from "./commands/calendar/remove";
export { CALENDARS_PER_RUN, syncCalendars, type SyncOptions } from "./commands/calendar/sync";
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
export { releaseHouse, releaseMember } from "./commands/release";
export {
  getCalendarScreen,
  type CalendarProgress,
  type CalendarScreen,
} from "./queries/calendar-screen";
export { getExportScreen, type ExportScreen } from "./queries/export-screen";
export { MAX_MONTHS } from "./rules/export-range";
export { GOOGLE_ERROR_CODES, GoogleError, isGoogleError, type GoogleErrorCode } from "./errors";
export {
  isFixedTestHost,
  isProjectPreview,
  purposeOf,
  readState,
  sameValue,
  signState,
  STATE_MINUTES,
  type ConnectionPurpose,
  type ConnectPurpose,
  type ConnectState,
} from "./rules/state";
export { openVisit, sealVisit, VISIT_MINUTES, type Visit } from "./rules/visit";

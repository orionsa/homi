import type { CalendarEntry } from "../rules/calendar-entry";
import type { GoogleFailure } from "../rules/failure";
import type { ConnectionPurpose } from "../rules/state";
import type { Workbook } from "../rules/workbook";

/**
 * What Homi asks of Google (specs 011 and 013, contracts/google-module.md). The real
 * one is http.ts; tests point it at a fake Google (tests/fakes/google-server.ts).
 *
 * There's no "revoke" on purpose: Google would end the access of every client
 * in Homi's Google project, the nightly backup's included (research R4).
 */
export type GoogleClient = {
  /**
   * Trades the one-time code from Google's screen for a lasting permission.
   * `purpose` is which permission must be in it; the export's when left out.
   */
  exchangeCode(
    code: string,
    verifier: string,
    redirectUri: string,
    purpose?: ConnectionPurpose,
  ): Promise<GoogleGrant>;
  /**
   * Trades the one-time code of an import for access of about an hour (spec
   * 015, research R2). A lasting permission isn't asked for, and if Google
   * sent one it would be dropped here.
   */
  exchangeForVisit(code: string, verifier: string, redirectUri: string): Promise<VisitGrant>;
  /** A one-hour token from the lasting one. Never stored. */
  accessToken(refreshToken: string): Promise<string>;
  /** Makes a new spreadsheet with every tab, in one call. */
  createSpreadsheet(accessToken: string, workbook: Workbook): Promise<{ fileId: string }>;
  /**
   * Rewrites Homi's own tabs in place, all at once or not at all. Other tabs,
   * and their formulas that point at Homi's, stay (AC-3.4). `beforeWrite` runs
   * right before each try; when it throws, nothing is written.
   */
  replaceHomiTabs(
    accessToken: string,
    fileId: string,
    workbook: Workbook,
    beforeWrite?: () => Promise<void>,
  ): Promise<void>;
  fileState(accessToken: string, fileId: string): Promise<"present" | "trashed" | "gone">;
  /** Moves a file Homi made to the Drive's trash. */
  trash(accessToken: string, fileId: string): Promise<void>;

  /**
   * Makes a "Homi" calendar. Its id can't be chosen, so it's tried again only
   * when Google says it did nothing (spec 013, research R5).
   */
  createCalendar(accessToken: string, timeZone: string): Promise<{ calendarId: string }>;
  calendarExists(accessToken: string, calendarId: string): Promise<boolean>;
  /** Removes a calendar Homi made. One that's already gone counts as done. */
  deleteCalendar(accessToken: string, calendarId: string): Promise<void>;
  /**
   * Adds an entry under the id Homi chose. `already_exists`: an earlier try got
   * there, though its answer didn't; replace it instead.
   */
  insertEntry(
    accessToken: string,
    calendarId: string,
    entry: CalendarEntry,
  ): Promise<"done" | "already_exists">;
  /** Replaces the whole entry. `missing`: it was deleted and Google won't bring it back. */
  replaceEntry(
    accessToken: string,
    calendarId: string,
    entry: CalendarEntry,
  ): Promise<"done" | "missing">;
  /** Removes an entry. `missing`: it was gone already, or its whole calendar is. */
  deleteEntry(
    accessToken: string,
    calendarId: string,
    entryId: string,
  ): Promise<"done" | "missing">;
};

export type GoogleGrant = {
  /** The connected Google account's address. */
  email: string;
  refreshToken: string;
  /** False when the person unticked the permission on Google's screen. */
  allowed: boolean;
};

export type VisitGrant = {
  accessToken: string;
  expiresAt: Date;
  /** False when the person unticked the permission on Google's screen. */
  allowed: boolean;
};

/**
 * A call to Google that didn't work. Its `code` is a short word of ours or
 * Google's own error name, safe to store and log (`export_runs.error_code`).
 * It never carries Google's message, the address called or a token.
 */
export class GoogleCallError extends Error {
  readonly kind: GoogleFailure;
  readonly code: string;
  /** Google's HTTP status, when it answered. */
  readonly status: number | undefined;

  constructor(kind: GoogleFailure, code: string, status?: number) {
    super(`Google call failed: ${kind} (${code})`);
    this.name = "GoogleCallError";
    this.kind = kind;
    this.code = code;
    this.status = status;
  }
}

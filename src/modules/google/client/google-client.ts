import type { GoogleFailure } from "../rules/failure";
import type { Workbook } from "../rules/workbook";

/**
 * What Homi asks of Google (spec 011, contracts/google-module.md). The real
 * one is http.ts; tests point it at a fake Google (tests/fakes/google-server.ts).
 *
 * There's no "revoke" on purpose: Google would end the access of every client
 * in Homi's Google project, the nightly backup's included (research R4).
 */
export type GoogleClient = {
  /** Trades the one-time code from Google's screen for a lasting permission. */
  exchangeCode(code: string, verifier: string, redirectUri: string): Promise<GoogleGrant>;
  /** A one-hour token from the lasting one. Never stored. */
  accessToken(refreshToken: string): Promise<string>;
  /** Makes a new spreadsheet with every tab, in one call. */
  createSpreadsheet(accessToken: string, workbook: Workbook): Promise<{ fileId: string }>;
  /** Replaces Homi's own tabs, all at once or not at all. Other tabs stay (AC-3.4). */
  replaceHomiTabs(accessToken: string, fileId: string, workbook: Workbook): Promise<void>;
  fileState(accessToken: string, fileId: string): Promise<"present" | "trashed" | "gone">;
  /** Moves a file Homi made to the Drive's trash. */
  trash(accessToken: string, fileId: string): Promise<void>;
};

export type GoogleGrant = {
  /** The connected Google account's address. */
  email: string;
  refreshToken: string;
  /** False when the person unticked the Drive permission on Google's screen. */
  filesAllowed: boolean;
};

/**
 * A call to Google that didn't work. Its `code` is a short word of ours or
 * Google's own error name, safe to store and log (`export_runs.error_code`).
 * It never carries Google's message, the address called or a token.
 */
export class GoogleCallError extends Error {
  readonly kind: GoogleFailure;
  readonly code: string;

  constructor(kind: GoogleFailure, code: string) {
    super(`Google call failed: ${kind} (${code})`);
    this.name = "GoogleCallError";
    this.kind = kind;
    this.code = code;
  }
}

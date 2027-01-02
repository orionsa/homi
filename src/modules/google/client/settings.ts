import type { Env } from "@/lib/env";

import type { ConnectionPurpose } from "../rules/state";
import { tokenKeyFrom } from "../rules/token-crypto";

/**
 * The one Drive permission Homi asks for: the files it makes itself (AC-6.2),
 * and a spreadsheet the adult chooses for an import (spec 015, research R1).
 */
export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

/** The one Calendar permission: calendars Homi makes, and what's in them (spec 013, AC-6.4). */
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";

/** The permission each kind of connection stands on. */
export const PERMISSIONS: Record<ConnectionPurpose, string> = {
  drive: DRIVE_FILE_SCOPE,
  calendar: CALENDAR_SCOPE,
};

/** Everything the google module needs from the app's settings. */
export type GoogleSettings = {
  clientId: string;
  clientSecret: string;
  /** Encrypts refresh tokens and signs `state`. */
  tokenKey: Buffer;
  /** Google's own screen, where the person agrees. */
  consentUrl: string;
  tokenUrl: string;
  sheetsUrl: string;
  filesUrl: string;
  calendarsUrl: string;
  /** Where a person opens a spreadsheet: this address, then its id. */
  documentsUrl: string;
};

/**
 * The Google settings, or null where they aren't set: neither the export nor
 * Calendar sync is available there, and everything else works (contracts/routes.md, "Settings"). The
 * addresses are Google's, or the fake Google's on a local run.
 */
export function googleSettings(
  env: Pick<
    Env,
    | "GOOGLE_DRIVE_CLIENT_ID"
    | "GOOGLE_DRIVE_CLIENT_SECRET"
    | "GOOGLE_TOKEN_KEY"
    | "GOOGLE_ACCOUNTS_URL"
    | "GOOGLE_API_URL"
  >,
): GoogleSettings | null {
  const {
    GOOGLE_DRIVE_CLIENT_ID: clientId,
    GOOGLE_DRIVE_CLIENT_SECRET: clientSecret,
    GOOGLE_TOKEN_KEY: key,
  } = env;
  if (!clientId || !clientSecret || !key) return null;
  const fakeApi = env.GOOGLE_API_URL?.replace(/\/+$/, "");
  const accounts = env.GOOGLE_ACCOUNTS_URL?.replace(/\/+$/, "") ?? "https://accounts.google.com";
  return {
    clientId,
    clientSecret,
    tokenKey: tokenKeyFrom(key),
    consentUrl: `${accounts}/o/oauth2/v2/auth`,
    tokenUrl: `${fakeApi ?? "https://oauth2.googleapis.com"}/token`,
    sheetsUrl: `${fakeApi ?? "https://sheets.googleapis.com"}/v4/spreadsheets`,
    filesUrl: `${fakeApi ?? "https://www.googleapis.com"}/drive/v3/files`,
    calendarsUrl: `${fakeApi ?? "https://www.googleapis.com"}/calendar/v3/calendars`,
    documentsUrl: fakeApi ? `${fakeApi}/spreadsheets` : "https://docs.google.com/spreadsheets/d",
  };
}

import { createHash } from "node:crypto";

import type { ConnectionPurpose } from "../rules/state";
import { DRIVE_FILE_SCOPE, PERMISSIONS, type GoogleSettings } from "./settings";

/**
 * The address of Google's own screen, where the person agrees (spec 011,
 * research R2). `offline` and `consent` make Google always give a lasting
 * token, which the nightly refresh needs, even on a second connect.
 * `select_account` lets them pick another account than the one they sign in
 * to Homi with.
 *
 * It asks for one permission, the export's or the calendar's, and the account's
 * address (spec 011, AC-6.2; spec 013, AC-6.4). `include_granted_scopes` is left
 * out on purpose, so the two stay separate (spec 013, research R2).
 */
export function consentAddress(
  settings: Pick<GoogleSettings, "clientId" | "consentUrl">,
  {
    purpose,
    redirectUri,
    state,
    verifier,
  }: { purpose: ConnectionPurpose; redirectUri: string; state: string; verifier: string },
): string {
  const url = new URL(settings.consentUrl);
  url.search = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: [PERMISSIONS[purpose], "openid", "email"].join(" "),
    access_type: "offline",
    prompt: "consent select_account",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return url.href;
}

/** A Google Sheets file: the only kind the chooser offers. */
const SPREADSHEET = "application/vnd.google-apps.spreadsheet";

/**
 * The address of Google's own file chooser (spec 015, research R1), where the
 * adult picks one spreadsheet to import from. Google allows no other
 * permission beside `drive.file` here, so Homi doesn't learn the account's
 * address. `online` asks for access of about an hour and nothing lasting.
 */
export function chooseSpreadsheetAddress(
  settings: Pick<GoogleSettings, "clientId" | "consentUrl">,
  { redirectUri, state, verifier }: { redirectUri: string; state: string; verifier: string },
): string {
  const url = new URL(settings.consentUrl);
  url.search = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: DRIVE_FILE_SCOPE,
    access_type: "online",
    prompt: "consent",
    trigger_onepick: "true",
    mimetypes: SPREADSHEET,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return url.href;
}
